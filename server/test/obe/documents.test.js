// O5: course documents — PDF checks, names, sizes, the division a page works on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pdfProblem, safeName, humanSize, currentDivision } from '../../src/services/obe/documents.js';

test('only real PDFs within the size limit are accepted', () => {
  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(200, 32)]);
  assert.equal(pdfProblem(pdf, 10), null);
  assert.equal(pdfProblem(Buffer.alloc(0), 10), 'Please choose a file.');
  assert.equal(pdfProblem(Buffer.from('%PDF-1'), 10), 'The file is empty.');
  assert.equal(pdfProblem(Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(200)]), 10), 'Only PDF files are accepted. Save the document as PDF and upload again.');
  assert.equal(pdfProblem(Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(2 * 1024 * 1024)]), 1), 'The file is larger than 1 MB.');
});

test('file names are cleaned', () => {
  assert.equal(safeName('C:\\Users\\me\\Course plan (A).pdf'), 'Course plan (A).pdf');
  assert.equal(safeName('../../etc/pass;wd.pdf'), 'pass_wd.pdf');
  assert.equal(safeName(''), 'document.pdf');
  assert.equal(safeName(`${'x'.repeat(300)}.pdf`).length, 180);
});

test('sizes read like the PHP module', () => {
  assert.equal(humanSize(300), '1 KB'); assert.equal(humanSize(235000), '229 KB'); assert.equal(humanSize(1500000), '1.4 MB');
});

test('the division a page works on', () => {
  assert.equal(currentDivision(['A', 'B'], ['B'], 'a', null), 'A');
  assert.equal(currentDivision(['A', 'B'], ['B'], 'Z', 'A'), 'A');
  assert.equal(currentDivision(['A', 'B'], ['B'], '', null), 'B');
  assert.equal(currentDivision(['A', 'B'], [], '', null), 'A');
  assert.equal(currentDivision([], [], '', null), null);
});
