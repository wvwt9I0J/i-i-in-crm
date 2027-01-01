package api

import (
	"context"
	"net/http"
	"slices"
	"strings"

	"bdy-crm/pkg/models"
	"bdy-crm/pkg/store"
)

// enforceTenantWrite validates and normalizes CompanyID + AccessRule on EVERY create/update mutation.
// Prevents cross-tenant IDOR injection, orphan unscoped writes by non-admins, and unauthorized "all" scope.
func (s *Server) enforceTenantWrite(
	ctx context.Context,
	r *http.Request,
	actor *models.User,
	companyID string,
	acl models.AccessRule,
) (string, models.AccessRule, bool) {
	cid := strings.TrimSpace(companyID)
	if acl.Scope == "" {
		acl.Scope = "company"
	}
	// Clean & deduplicate acl.CompanyIDs
	cleanACLCompanies := make([]string, 0, len(acl.CompanyIDs))
	for _, id := range acl.CompanyIDs {
		id = strings.TrimSpace(id)
		if id != "" && !slices.Contains(cleanACLCompanies, id) {
			cleanACLCompanies = append(cleanACLCompanies, id)
		}
	}
	acl.CompanyIDs = cleanACLCompanies

	if actor.Role == models.RoleAdmin {
		// Normalize legacy "all" to "partnership" if companies are specified, else "company"
		if acl.Scope == "all" {
			if len(acl.CompanyIDs) > 1 {
				acl.Scope = "partnership"
			} else {
				acl.Scope = "company"
			}
		}
		if cid == "" && len(acl.CompanyIDs) > 0 {
			cid = acl.CompanyIDs[0]
		}
		return cid, acl, true
	}

	partnerships, _ := s.store.ListPartnerships(ctx)
	directAllowed := store.EffectiveCompanyIDs(actor, partnerships, false)
	partnerAllowed := store.EffectiveCompanyIDs(actor, partnerships, true)

	if len(directAllowed) == 0 {
		s.audit(ctx, r, actor, "tenant_violation", "tenant_guard", "", "no_company_assigned")
		return "", acl, false
	}

	// Non-admin can NEVER set scope="all"
	if acl.Scope == "all" {
		acl.Scope = "company"
	}

	// Auto-bind empty companyId to actor's primary company so non-admins NEVER create unscoped rows
	if cid == "" {
		cid = directAllowed[0]
	}
	if !slices.Contains(directAllowed, cid) {
		s.audit(ctx, r, actor, "tenant_violation", "tenant_guard", cid, "foreign_company_write_blocked")
		return "", acl, false
	}

	// Validate acl.CompanyIDs stays strictly inside actor's boundary
	allowedForACL := directAllowed
	if acl.Scope == "partnership" {
		allowedForACL = partnerAllowed
	}
	for _, ac := range acl.CompanyIDs {
		if !slices.Contains(allowedForACL, ac) {
			s.audit(ctx, r, actor, "tenant_violation", "tenant_guard", ac, "foreign_acl_company_blocked")
			return "", acl, false
		}
	}

	// Strip any foreign user/group IDs injected into acl.UserAccess or acl.GroupAccess
	if len(acl.UserAccess) > 0 {
		allUsers, _ := s.store.ListUsers(ctx)
		allowedUsers := map[string]bool{}
		for _, u := range allUsers {
			for _, uc := range u.CompanyIDs {
				if slices.Contains(partnerAllowed, uc) {
					allowedUsers[u.ID] = true
					break
				}
			}
		}
		cleanUA := make(map[string]string, len(acl.UserAccess))
		for uid, lv := range acl.UserAccess {
			if allowedUsers[uid] {
				cleanUA[uid] = lv
			}
		}
		acl.UserAccess = cleanUA
	}
	if len(acl.GroupAccess) > 0 {
		allGroups, _ := s.store.ListGroups(ctx)
		allowedGroups := map[string]bool{}
		for _, g := range allGroups {
			if g.CompanyID != "" && slices.Contains(partnerAllowed, g.CompanyID) {
				allowedGroups[g.ID] = true
			}
		}
		cleanGA := make(map[string]string, len(acl.GroupAccess))
		for gid, lv := range acl.GroupAccess {
			if allowedGroups[gid] {
				cleanGA[gid] = lv
			}
		}
		acl.GroupAccess = cleanGA
	}

	return cid, acl, true
}

// userInActorScope checks whether targetUser belongs to actor's tenant boundary.
func (s *Server) userInActorScope(ctx context.Context, actor, target *models.User) bool {
	if actor.Role == models.RoleAdmin {
		return true
	}
	if target.ID == actor.ID {
		return true
	}
	if target.Role == models.RoleAdmin {
		return false
	}
	partnerships, _ := s.store.ListPartnerships(ctx)
	eff := store.EffectiveCompanyIDs(actor, partnerships, false)
	for _, cid := range target.CompanyIDs {
		if slices.Contains(eff, cid) {
			return true
		}
	}
	return false
}

// companyIDsInActorScope ensures all company IDs assigned by a non-admin belong to their own tenant scope.
func (s *Server) companyIDsInActorScope(ctx context.Context, actor *models.User, cids []string) ([]string, bool) {
	if actor.Role == models.RoleAdmin {
		return cids, true
	}
	partnerships, _ := s.store.ListPartnerships(ctx)
	eff := store.EffectiveCompanyIDs(actor, partnerships, false)
	if len(eff) == 0 {
		return nil, false
	}
	if len(cids) == 0 {
		return []string{eff[0]}, true
	}
	out := make([]string, 0, len(cids))
	for _, id := range cids {
		id = strings.TrimSpace(id)
		if id == "" {
			continue
		}
		if !slices.Contains(eff, id) {
			return nil, false
		}
		if !slices.Contains(out, id) {
			out = append(out, id)
		}
	}
	if len(out) == 0 {
		return []string{eff[0]}, true
	}
	return out, true
}

// filterGroupsForUser strictly isolates Klasman groups to the user's companies.
// Global (companyId == "") groups are NEVER leaked to unrelated single-company tenants.
func filterGroupsForUser(user *models.User, groups []models.Group, partnerships []models.Partnership) []models.Group {
	if user.Role == models.RoleAdmin {
		return groups
	}
	eff := store.EffectiveCompanyIDs(user, partnerships, false)
	effSet := map[string]bool{}
	for _, id := range eff {
		effSet[id] = true
	}
	out := make([]models.Group, 0, len(groups))
	for _, g := range groups {
		if g.CompanyID != "" {
			if effSet[g.CompanyID] {
				out = append(out, g)
			}
			continue
		}
		// Unscoped group: only visible if user is explicitly a member or created it
		if slices.Contains(user.GroupIDs, g.ID) || g.CreatedBy == user.ID {
			out = append(out, g)
		}
	}
	return out
}