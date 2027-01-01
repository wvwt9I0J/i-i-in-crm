package models

import "strings"

// DepartmentInfo defines a canonical SQL department code and its default Klasman group metadata.
type DepartmentInfo struct {
	Code             string `json:"code"`
	Label            string `json:"label"`
	DefaultGroupName string `json:"defaultGroupName"`
	Color            string `json:"color"`
}

// JobTitleOption defines a canonical SQL job title bound to a Role and Department.
type JobTitleOption struct {
	Title      string `json:"title"`
	Role       Role   `json:"role"`
	Department string `json:"department"`
}

var StandardDepartments = []DepartmentInfo{
	{Code: "yonetim", Label: "Yönetim", DefaultGroupName: "Yönetim Grubu", Color: "#1e293b"},
	{Code: "satis", Label: "Satış", DefaultGroupName: "Satış Grubu", Color: "#0f766e"},
	{Code: "muhasebe", Label: "Muhasebe & Finans", DefaultGroupName: "Muhasebe Grubu", Color: "#b45309"},
	{Code: "yazilim", Label: "Yazılım & Teknoloji", DefaultGroupName: "Yazılım Grubu", Color: "#1d4ed8"},
	{Code: "grafik", Label: "Grafik & Tasarım", DefaultGroupName: "Grafik Grubu", Color: "#7c3aed"},
	{Code: "pazarlama", Label: "Pazarlama & Sosyal Medya", DefaultGroupName: "Pazarlama Grubu", Color: "#be185d"},
	{Code: "operasyon", Label: "Operasyon & Saha", DefaultGroupName: "Operasyon Grubu", Color: "#047857"},
	{Code: "musteri_iliskileri", Label: "Müşteri İlişkileri", DefaultGroupName: "Müşteri İlişkileri Grubu", Color: "#0369a1"},
	{Code: "teknik_destek", Label: "Teknik Destek", DefaultGroupName: "Teknik Destek Grubu", Color: "#4338ca"},
	{Code: "idari", Label: "İdari İşler & İK", DefaultGroupName: "İdari İşler Grubu", Color: "#475569"},
	{Code: "genel", Label: "Genel / Stajyer", DefaultGroupName: "Genel Grup", Color: "#64748b"},
}

var StandardJobTitles = []JobTitleOption{
	// Eleman (Employee)
	{Title: "Satış Elemanı", Role: RoleEmployee, Department: "satis"},
	{Title: "Muhasebe Elemanı", Role: RoleEmployee, Department: "muhasebe"},
	{Title: "Yazılım Elemanı", Role: RoleEmployee, Department: "yazilim"},
	{Title: "Grafik Tasarım Elemanı", Role: RoleEmployee, Department: "grafik"},
	{Title: "Pazarlama / Sosyal Medya Elemanı", Role: RoleEmployee, Department: "pazarlama"},
	{Title: "Müşteri Temsilcisi", Role: RoleEmployee, Department: "musteri_iliskileri"},
	{Title: "Operasyon / Saha Elemanı", Role: RoleEmployee, Department: "operasyon"},
	{Title: "Teknik Destek Elemanı", Role: RoleEmployee, Department: "teknik_destek"},
	{Title: "İdari İşler / Sekreterya", Role: RoleEmployee, Department: "idari"},
	{Title: "Stajyer", Role: RoleEmployee, Department: "genel"},

	// Muhasebeci (Accountant)
	{Title: "Baş Muhasebeci / Mali Müşavir", Role: RoleAccountant, Department: "muhasebe"},
	{Title: "Ön Muhasebe Uzmanı", Role: RoleAccountant, Department: "muhasebe"},
	{Title: "Finans ve Maliyet Uzmanı", Role: RoleAccountant, Department: "muhasebe"},
	{Title: "Faturalama ve Cari Takip Uzmanı", Role: RoleAccountant, Department: "muhasebe"},

	// Müdür Yardımcısı (Assistant Manager)
	{Title: "Genel Müdür Yardımcısı", Role: RoleAssistantManager, Department: "yonetim"},
	{Title: "Satış Müdür Yardımcısı", Role: RoleAssistantManager, Department: "satis"},
	{Title: "Operasyon Müdür Yardımcısı", Role: RoleAssistantManager, Department: "operasyon"},
	{Title: "Yazılım / Teknik Müdür Yardımcısı", Role: RoleAssistantManager, Department: "yazilim"},
	{Title: "Grafik / Kreatif Müdür Yardımcısı", Role: RoleAssistantManager, Department: "grafik"},
	{Title: "Pazarlama Müdür Yardımcısı", Role: RoleAssistantManager, Department: "pazarlama"},
	{Title: "Finans Müdür Yardımcısı", Role: RoleAssistantManager, Department: "muhasebe"},
	{Title: "İdari İşler Müdür Yardımcısı", Role: RoleAssistantManager, Department: "idari"},

	// Müdür (Manager)
	{Title: "Genel Müdür", Role: RoleManager, Department: "yonetim"},
	{Title: "Şirket Müdürü", Role: RoleManager, Department: "yonetim"},
	{Title: "Satış Müdürü", Role: RoleManager, Department: "satis"},
	{Title: "Operasyon Müdürü", Role: RoleManager, Department: "operasyon"},
	{Title: "Yazılım / Teknoloji Müdürü", Role: RoleManager, Department: "yazilim"},
	{Title: "Kreatif / Tasarım Müdürü", Role: RoleManager, Department: "grafik"},
	{Title: "Finans Müdürü", Role: RoleManager, Department: "muhasebe"},
	{Title: "Pazarlama Müdürü", Role: RoleManager, Department: "pazarlama"},

	// Admin
	{Title: "Sistem Yöneticisi (Kurucu)", Role: RoleAdmin, Department: "yonetim"},
}

func IsValidRole(r Role) bool {
	switch r {
	case RoleAdmin, RoleManager, RoleAssistantManager, RoleAccountant, RoleEmployee:
		return true
	default:
		return false
	}
}

func FindDepartment(code string) (DepartmentInfo, bool) {
	c := strings.TrimSpace(strings.ToLower(code))
	for _, d := range StandardDepartments {
		if d.Code == c {
			return d, true
		}
	}
	return DepartmentInfo{}, false
}

// NormalizeJobAssignment keeps SQL users.title and users.department canonical and clean.
func NormalizeJobAssignment(role Role, department, title string) (normDept, normTitle string) {
	t := strings.TrimSpace(title)
	d := strings.TrimSpace(strings.ToLower(department))

	// Exact match against standard catalog for the role
	for _, opt := range StandardJobTitles {
		if opt.Role == role && strings.EqualFold(opt.Title, t) {
			return opt.Department, opt.Title
		}
	}
	// Match by title regardless of role if department not provided
	if t != "" {
		for _, opt := range StandardJobTitles {
			if strings.EqualFold(opt.Title, t) {
				if _, ok := FindDepartment(d); ok {
					return d, opt.Title
				}
				return opt.Department, opt.Title
			}
		}
	}
	// Valid department provided, pick canonical default title if title empty
	if _, ok := FindDepartment(d); ok {
		if t == "" {
			for _, opt := range StandardJobTitles {
				if opt.Role == role && opt.Department == d {
					return d, opt.Title
				}
			}
		}
		return d, t
	}
	// Fallback defaults by role so SQL never has chaotic/empty role-title pairs
	switch role {
	case RoleAdmin:
		if t == "" { t = "Sistem Yöneticisi (Kurucu)" }
		return "yonetim", t
	case RoleManager:
		if t == "" { t = "Şirket Müdürü" }
		return "yonetim", t
	case RoleAssistantManager:
		if t == "" { t = "Genel Müdür Yardımcısı" }
		return "yonetim", t
	case RoleAccountant:
		if t == "" { t = "Ön Muhasebe Uzmanı" }
		return "muhasebe", t
	default:
		if t == "" { t = "Operasyon / Saha Elemanı" }
		return "genel", t
	}
}