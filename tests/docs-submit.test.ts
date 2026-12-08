import { describe, expect, it } from 'vitest'
import {
  buildRowWriteAndRenumberRequests,
  buildStructuralInsertRequest,
  findPrayerLogTable,
  isDataRowOccupied,
  normalizeDateKey,
  planTableRowInsertion,
  type DocTableElement,
  type DocTableRow,
} from '../api/docs-submit'

function makeRow(params: {
  no: string
  date?: string
  time?: string
  hasImage?: boolean
  note?: string
  baseIndex?: number
  extraNoParagraph?: string
}): DocTableRow {
  const base = params.baseIndex ?? 10
  const noText = params.no
  const noEnd = base + noText.length + 1
  const noContent = [
    {
      startIndex: base,
      endIndex: noEnd,
      paragraph: { elements: [{ textRun: { content: `${noText}\n` } }] },
    },
  ]
  if (params.extraNoParagraph !== undefined) {
    const secondStart = noEnd
    const secondEnd = secondStart + params.extraNoParagraph.length + 1
    noContent.push({
      startIndex: secondStart,
      endIndex: secondEnd,
      paragraph: {
        elements: [{ textRun: { content: `${params.extraNoParagraph}\n` } }],
      },
    })
  }

  const dateText = params.date ?? ''
  const dateStart = base + 30
  const timeText = params.time ?? ''
  const timeStart = base + 60
  const photoStart = base + 90
  const noteText = params.note ?? ''
  const noteStart = base + 120

  return {
    tableCells: [
      { content: noContent },
      {
        content: [
          {
            startIndex: dateStart,
            endIndex: dateStart + dateText.length + 1,
            paragraph: { elements: [{ textRun: { content: `${dateText}\n` } }] },
          },
        ],
      },
      {
        content: [
          {
            startIndex: timeStart,
            endIndex: timeStart + timeText.length + 1,
            paragraph: { elements: [{ textRun: { content: `${timeText}\n` } }] },
          },
        ],
      },
      {
        content: [
          {
            startIndex: photoStart,
            endIndex: photoStart + 1,
            paragraph: {
              elements: params.hasImage
                ? [{ inlineObjectElement: { inlineObjectId: 'kix.img1' } }]
                : [{ textRun: { content: '\n' } }],
            },
          },
        ],
      },
      {
        content: [
          {
            startIndex: noteStart,
            endIndex: noteStart + noteText.length + 1,
            paragraph: { elements: [{ textRun: { content: `${noteText}\n` } }] },
          },
        ],
      },
    ],
  }
}

describe('docs-submit auto-row expansion and sequential numbering', () => {
  it('normalizes ISO, DMY, and Indonesian month dates consistently', () => {
    expect(normalizeDateKey('2026-12-08')).toBe('2026-12-08')
    expect(normalizeDateKey('8/12/2026')).toBe('2026-12-08')
    expect(normalizeDateKey('04 Des 2026')).toBe('2026-12-04')
    expect(normalizeDateKey('6 November 2026')).toBe('2026-11-06')
    expect(normalizeDateKey('—')).toBe('')
    expect(normalizeDateKey('TBA')).toBe('')
  })

  it('automatically appends a new row below the last row when the table is full', () => {
    const rows: DocTableRow[] = [
      makeRow({ no: 'No', date: 'Tanggal', time: 'Waktu', note: 'Catatan' }),
      makeRow({ no: '1', date: '2026-11-06', time: '11:50', hasImage: true }),
      makeRow({ no: '2', date: '2026-11-07', time: '11:52', hasImage: true }),
    ]

    const plan = planTableRowInsertion(rows, '2026-12-08', '12:05')
    expect(plan).toEqual({
      action: 'append',
      anchorRowIndex: 2,
      targetRowIdx: 3,
      needsRefetch: true,
    })

    const insertReq = buildStructuralInsertRequest('t.dhuhur', 20, plan)
    expect(insertReq).toEqual({
      insertTableRow: {
        tableCellLocation: {
          tableStartLocation: { tabId: 't.dhuhur', index: 20 },
          rowIndex: 2,
          columnIndex: 0,
        },
        insertBelow: true,
      },
    })
  })

  it('appends row 1 cleanly when a table currently only has the header row', () => {
    const rows: DocTableRow[] = [
      makeRow({ no: 'No', date: 'Tanggal', time: 'Waktu', note: 'Catatan' }),
    ]

    const plan = planTableRowInsertion(rows, '2026-12-08', '04:30')
    expect(plan).toEqual({
      action: 'append',
      anchorRowIndex: 0,
      targetRowIdx: 1,
      needsRefetch: true,
    })
  })

  it('inserts chronologically above newer dates even when existing rows use Indonesian textual dates', () => {
    const rows: DocTableRow[] = [
      makeRow({ no: 'No', date: 'Tanggal', time: 'Waktu', note: 'Catatan' }),
      makeRow({ no: '1', date: '06 Nov 2026', time: '11:50', hasImage: true }),
      makeRow({ no: '2', date: '04 Des 2026', time: '12:00', hasImage: true }),
    ]

    const plan = planTableRowInsertion(rows, '2026-11-20', '11:55')
    expect(plan).toEqual({
      action: 'insert_before',
      anchorRowIndex: 2,
      targetRowIdx: 2,
      needsRefetch: true,
    })

    const insertReq = buildStructuralInsertRequest('t.dhuhur', 20, plan)
    expect(insertReq).toMatchObject({
      insertTableRow: {
        tableCellLocation: { rowIndex: 2 },
        insertBelow: false,
      },
    })
  })

  it('never overwrites a row that already has a photo or time, and treats placeholder dashes as reusable', () => {
    const occupiedPhotoOnly = makeRow({ no: '1', date: '', time: '', hasImage: true })
    const reusableDash = makeRow({ no: '2', date: '-', time: '', hasImage: false })
    const reusableBlank = makeRow({ no: '3', date: '', time: '', hasImage: false })

    expect(isDataRowOccupied(occupiedPhotoOnly)).toBe(true)
    expect(isDataRowOccupied(reusableDash)).toBe(false)
    expect(isDataRowOccupied(reusableBlank)).toBe(false)

    const rows = [
      makeRow({ no: 'No', date: 'Tanggal', time: 'Waktu', note: 'Catatan' }),
      occupiedPhotoOnly,
    ]
    const plan = planTableRowInsertion(rows, '2026-12-08', '12:00')
    expect(plan.action).toBe('append')
    expect(plan.targetRowIdx).toBe(2)
  })

  it('appends below the last row instead of putting a newer date into a stray blank row above older entries', () => {
    const rows = [
      makeRow({ no: 'No', date: 'Tanggal', time: 'Waktu', note: 'Catatan' }),
      makeRow({ no: '1', date: '', time: '', hasImage: false }),
      makeRow({ no: '2', date: '2026-11-10', time: '11:50', hasImage: true }),
    ]

    const plan = planTableRowInsertion(rows, '2026-12-08', '12:05')
    expect(plan).toEqual({
      action: 'append',
      anchorRowIndex: 2,
      targetRowIdx: 3,
      needsRefetch: true,
    })
  })

  it('auto-numbers newly appended rows sequentially (1, 2, 3...) and cleans multi-paragraph No cells', () => {
    const freshRows: DocTableRow[] = [
      makeRow({ no: 'No', date: 'Tanggal', time: 'Waktu', note: 'Catatan', baseIndex: 10 }),
      makeRow({ no: '1', date: '2026-11-06', time: '11:50', hasImage: true, baseIndex: 200 }),
      makeRow({
        no: '2',
        extraNoParagraph: 'old',
        date: '2026-11-07',
        time: '11:52',
        hasImage: true,
        baseIndex: 400,
      }),
      // Newly appended row 3 has empty No cell
      makeRow({ no: '', date: '', time: '', hasImage: false, baseIndex: 600 }),
    ]

    const reqs = buildRowWriteAndRenumberRequests({
      tabId: 't.dhuhur',
      tableStartIndex: 10,
      freshRows,
      targetRowIdx: 3,
      tanggal: '2026-12-08',
      waktu: '12:05',
      catatan: 'Berjamaah di Masjid',
      imageUri: 'https://blob.example/img.jpg',
    })

    // Row 3 No cell (index 600) must get "3" inserted
    const insertRow3No = reqs.find(
      (r) =>
        'insertText' in r &&
        (r.insertText as { location: { index: number }; text: string }).location.index === 600
    )
    expect(insertRow3No).toMatchObject({
      insertText: { location: { tabId: 't.dhuhur', index: 600 }, text: '3' },
    })

    // Multi-paragraph No cell on row 2 (index 400) must delete across both paragraphs before inserting "2"
    const deleteRow2No = reqs.find(
      (r) =>
        'deleteContentRange' in r &&
        (r.deleteContentRange as { range: { startIndex: number } }).range.startIndex === 400
    )
    expect(deleteRow2No).toBeDefined()

    // Target row 3 data mutations must appear in descending index order (note > photo > time > date > no)
    const contentMutations = reqs.filter(
      (r) => 'insertText' in r || 'insertInlineImage' in r || 'deleteContentRange' in r
    )
    const indices = contentMutations.map((r) => {
      if ('insertText' in r) return (r.insertText as { location: { index: number } }).location.index
      if ('insertInlineImage' in r) {
        return (r.insertInlineImage as { location: { index: number } }).location.index
      }
      return (r.deleteContentRange as { range: { startIndex: number } }).range.startIndex
    })
    for (let i = 1; i < indices.length; i++) {
      expect(indices[i - 1]).toBeGreaterThanOrEqual(indices[i])
    }
  })

  it('prefers the 5-column prayer log table when a tab also has a smaller metadata table', () => {
    const metadataTable: DocTableElement = {
      startIndex: 5,
      table: {
        tableRows: [
          {
            tableCells: [
              { content: [{ paragraph: { elements: [{ textRun: { content: 'Nama\n' } }] } }] },
              { content: [{ paragraph: { elements: [{ textRun: { content: 'Hanan\n' } }] } }] },
            ],
          },
        ],
      },
    }
    const logTable: DocTableElement = {
      startIndex: 40,
      table: {
        tableRows: [
          makeRow({ no: 'No', date: 'Tanggal', time: 'Waktu', note: 'Catatan' }),
        ],
      },
    }

    const picked = findPrayerLogTable([
      metadataTable as unknown as Record<string, unknown>,
      logTable as unknown as Record<string, unknown>,
    ])
    expect(picked?.startIndex).toBe(40)
  })
})
