import { describe, expect, it } from 'vitest'
import {
  buildRenumberAndLayoutRequests,
  buildRowDeletionRequests,
  findMatchingRowIndices,
  isAllowedOrigin,
  isValidDocId,
  normalizeDateString,
  normalizeTabCandidates,
  normalizeTimeKey,
  type DocTableRow,
} from '../api/docs-delete'

function makeRow(
  no: string,
  date: string,
  time: string,
  note = 'Berjamaah di Masjid',
  baseIndex = 10
): DocTableRow {
  const noEnd = baseIndex + no.length + 1
  return {
    tableCells: [
      {
        content: [
          {
            startIndex: baseIndex,
            endIndex: noEnd,
            paragraph: { elements: [{ textRun: { content: `${no}\n` } }] },
          },
        ],
      },
      {
        content: [
          {
            paragraph: { elements: [{ textRun: { content: `${date}\n` } }] },
          },
        ],
      },
      {
        content: [
          {
            paragraph: { elements: [{ textRun: { content: `${time}\n` } }] },
          },
        ],
      },
      { content: [{ paragraph: { elements: [{ textRun: { content: '\n' } }] } }] },
      {
        content: [
          {
            paragraph: { elements: [{ textRun: { content: `${note}\n` } }] },
          },
        ],
      },
    ],
  }
}

describe('docs-delete pure helpers', () => {
  it('normalizes ISO, DMY, and Indonesian textual dates identically to docs-history', () => {
    expect(normalizeDateString('2026-12-08')).toBe('2026-12-08')
    expect(normalizeDateString('8/12/2026')).toBe('2026-12-08')
    expect(normalizeDateString('06 Nov 2026')).toBe('2026-11-06')
    expect(normalizeDateString('4 Desember 2026')).toBe('2026-12-04')
    expect(normalizeDateString('')).toBeNull()
  })

  it('normalizes time keys and maps Friday Jum\'at and Dzuhur to DHUHUR&JUMAT tab candidates', () => {
    expect(normalizeTimeKey('12:15')).toBe('12:15')
    expect(normalizeTimeKey('4.35')).toBe('04:35')
    expect(normalizeTimeKey('--:--')).toBeNull()
    expect(normalizeTabCandidates("SHALAT JUM'AT")).toContain('DHUHUR&JUMAT')
    expect(normalizeTabCandidates('NGAJI BERSAMA')).toContain('MENGAJI')
    expect(normalizeTabCandidates('TAHAJUD')).toContain('TAHAJJUD')
  })

  it('finds exact row matching date, and disambiguates duplicate dates by time', () => {
    const rows: DocTableRow[] = [
      makeRow('No', 'Tanggal', 'Waktu'),
      makeRow('1', '2026-11-06', '12:00'),
      makeRow('2', '2026-12-08', '12:05'),
      makeRow('3', '2026-12-08', '12:20'),
    ]

    expect(findMatchingRowIndices(rows, '2026-11-06')).toEqual([1])
    expect(findMatchingRowIndices(rows, '2026-12-08', '12:20')).toEqual([3])
    expect(findMatchingRowIndices(rows, '2026-12-08', '12:55')).toEqual([])
    expect(findMatchingRowIndices(rows, '2026-12-08', '--:--')).toEqual([2, 3])
    expect(findMatchingRowIndices(rows, '2026-12-01')).toEqual([])
  })

  it('validates Google Docs IDs and allowed origins strictly', () => {
    expect(isValidDocId('1X7qImiF13UCqWBapT9Hnxn621DkuJGMrRK_9hl1oaJQ')).toBe(true)
    expect(isValidDocId('../etc/passwd')).toBe(false)
    expect(isValidDocId('short')).toBe(false)
    expect(isAllowedOrigin('https://sholat.naan.my.id')).toBe(true)
    expect(isAllowedOrigin('http://127.0.0.1:4177')).toBe(true)
    expect(isAllowedOrigin(undefined)).toBe(true)
    expect(isAllowedOrigin('https://evil.example.com')).toBe(false)
  })

  it('inserts a clean blank row before deleting the only data row so the table never collapses', () => {
    const reqs = buildRowDeletionRequests('t.abc', 42, 2, [1])
    expect(reqs).toHaveLength(2)
    expect(reqs[0]).toMatchObject({
      insertTableRow: {
        tableCellLocation: {
          tableStartLocation: { tabId: 't.abc', index: 42 },
          rowIndex: 1,
          columnIndex: 0,
        },
        insertBelow: true,
      },
    })
    expect(reqs[1]).toMatchObject({
      deleteTableRow: {
        tableCellLocation: {
          tableStartLocation: { tabId: 't.abc', index: 42 },
          rowIndex: 1,
          columnIndex: 0,
        },
      },
    })
  })

  it('deletes multiple rows in strictly descending rowIndex order without inserting an extra blank row when data remains', () => {
    const reqs = buildRowDeletionRequests('t.abc', 42, 5, [1, 3])
    expect(reqs).toHaveLength(2)
    expect(reqs[0]).toMatchObject({
      deleteTableRow: {
        tableCellLocation: { rowIndex: 3 },
      },
    })
    expect(reqs[1]).toMatchObject({
      deleteTableRow: {
        tableCellLocation: { rowIndex: 1 },
      },
    })
  })

  it('renumbers remaining rows sequentially (1, 2, 3...) in descending index order and re-applies 510pt layout', () => {
    const freshRows: DocTableRow[] = [
      makeRow('No', 'Tanggal', 'Waktu', 'Catatan', 10),
      makeRow('1', '2026-11-06', '04:35', 'Masjid', 50),
      makeRow('3', '2026-11-08', '04:40', 'Masjid', 120),
      makeRow('4', '2026-11-09', '04:42', 'Masjid', 200),
    ]

    const reqs = buildRenumberAndLayoutRequests('t.subuh', 10, freshRows)
    const textReqs = reqs.filter(
      (r) => 'deleteContentRange' in r || 'insertText' in r
    )
    expect(textReqs).toHaveLength(4)
    expect(textReqs[0]).toMatchObject({
      deleteContentRange: { range: { tabId: 't.subuh', startIndex: 200, endIndex: 201 } },
    })
    expect(textReqs[1]).toMatchObject({
      insertText: { location: { tabId: 't.subuh', index: 200 }, text: '3' },
    })
    expect(textReqs[2]).toMatchObject({
      deleteContentRange: { range: { tabId: 't.subuh', startIndex: 120, endIndex: 121 } },
    })
    expect(textReqs[3]).toMatchObject({
      insertText: { location: { tabId: 't.subuh', index: 120 }, text: '2' },
    })

    const layoutReqs = reqs.filter(
      (r) => 'updateTableColumnProperties' in r || 'updateTableCellStyle' in r
    )
    expect(layoutReqs).toHaveLength(6)
  })
})
