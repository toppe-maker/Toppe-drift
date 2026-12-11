const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../server/db');
const { importPicks, parseDate } = require('../scripts/import-picks');

test('datoer fra Google Sheets, inkludert år skrevet som 0022', () => {
  assert.equal(parseDate('6/18/0022', 2022), '2022-06-18');
  assert.equal(parseDate('6/19/2022 9:19:20'), '2022-06-19');
  assert.equal(parseDate('19.06.2023'), '2023-06-19');
});

test('import av 2022-formatet (utdrag fra arket)', () => {
  const db = open(':memory:');
  const csv = [
    'Timestamp,Navn,400,250,500,Dato,Timer,Kg',
    '6/19/2022 9:19:20,Lars Erik,,50,,6/18/0022,1.5,12.5',
    '6/19/2022 18:59:22,Nils Gunnar,12,,,6/19/2022,0.5,4.8',
    '6/21/2022 13:37:01,Kristoffer,14,1,,6/21/2022,6,5.85',
  ].join('\n');
  const r = importPicks(db, 'sheets2022', csv);
  assert.equal(r.rows, 4); // Kristoffer har to kurvstørrelser
  const kg = db.prepare('SELECT SUM(baskets * basket_grams) / 1000.0 kg FROM picks').get().kg;
  assert.equal(Math.round(kg * 100) / 100, 12.5 + 4.8 + 5.85);
  const lars = db.prepare("SELECT * FROM picks WHERE picker_name = 'Lars Erik'").get();
  assert.equal(lars.date, '2022-06-18');
  assert.equal(lars.basket_grams, 250);
  assert.equal(lars.picking_hours, 1.5);
});

test('import av ConnecTeam-skjemaet «Strawberry picking»', () => {
  const db = open(':memory:');
  const csv = [
    'Your Name:;Number of crates with 400g in the large tunnel:;Number of crates with 400g in the small tunnel behind the tomatoes:;Number of crates with 400g in the green house behind the barn:;Total hours worked:;The date you picked:',
    'Vu Duong;120;0;30;8,5;2026-06-12',
  ].join('\n');
  const r = importPicks(db, 'connecteam', csv);
  assert.equal(r.rows, 2);
  const rows = db.prepare('SELECT p.*, s.name_no FROM picks p JOIN sites s ON s.id = p.site_id ORDER BY p.id').all();
  assert.equal(rows[0].name_no, 'Store tunnel');
  assert.equal(rows[1].name_no, 'Veksthuset bak fjøset');
  assert.equal(rows[0].picking_hours, 8.5);
  assert.equal(rows[1].picking_hours, null);
});
