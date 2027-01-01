import type { SheetData } from '../../lib/formulas'
import type { SlideItem } from '../../lib/export'

export function defaultExcelContent(): { sheets: SheetData[] } {
  return {
    sheets: [
      {
        name: 'Sayfa 1',
        rows: 22,
        cols: 10,
        cells: {
          A1: { raw: 'Kalem', bold: true },
          B1: { raw: 'Adet', bold: true, align: 'right' },
          C1: { raw: 'Birim Fiyat', bold: true, align: 'right' },
          D1: { raw: 'Toplam', bold: true, align: 'right' },
          A2: { raw: 'Örnek Hizmet' },
          B2: { raw: '3', align: 'right' },
          C2: { raw: '1500', align: 'right', format: 'currency' },
          D2: { raw: '=B2*C2', align: 'right', format: 'currency' },
          A3: { raw: 'Genel Toplam', bold: true },
          D3: { raw: '=TOPLA(D2:D2)', bold: true, align: 'right', format: 'currency' },
        },
      },
    ],
  }
}

export function defaultWordContent(): { html: string } {
  return {
    html: '<h1>Kurumsal Belge</h1><p>Buraya sözleşme, toplantı notu veya raporunuzu yazabilirsiniz.</p>',
  }
}

export function defaultSlidesContent(): { slides: SlideItem[] } {
  return {
    slides: [
      {
        id: 's1',
        bg: '#14161b',
        textColor: '#f4f4f5',
        elements: [
          { id: 'e1', type: 'heading', x: 8, y: 24, w: 84, h: 18, content: 'BDY Kurumsal Sunum', fontSize: 34 },
          { id: 'e2', type: 'text', x: 8, y: 48, w: 72, h: 20, content: 'Dönem özeti, anlaşmalar ve hedef planlaması', fontSize: 16 },
        ],
      },
      {
        id: 's2',
        bg: '#ffffff',
        textColor: '#171717',
        elements: [
          { id: 'e3', type: 'heading', x: 8, y: 10, w: 84, h: 14, content: 'Öne Çıkan Göstergeler', fontSize: 26 },
          { id: 'e4', type: 'metric', x: 8, y: 34, w: 38, h: 30, content: '%100', sublabel: 'Hedef Gerçekleşme', bg: '#f3f1ec', fontSize: 28 },
          { id: 'e5', type: 'metric', x: 52, y: 34, w: 38, h: 30, content: '12 Ay', sublabel: 'Ortalama Anlaşma Süresi', bg: '#f3f1ec', fontSize: 28 },
        ],
      },
    ],
  }
}