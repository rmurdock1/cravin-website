import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachmentNamesFromBody, docMime, emailDocPath, gmailAttachments } from '@/lib/catering-email-documents';
import { cleanDocuments } from '@/lib/catering-email-proposal';

test('attachments the documents bucket can hold', () => {
  const files = gmailAttachments({
    mimeType: 'multipart/mixed',
    parts: [
      { mimeType: 'text/plain', body: { data: 'aGk' } },
      { mimeType: 'application/octet-stream', filename: 'Invoice 12-22-26.pdf', body: { attachmentId: 'a1', size: 52000 } },
      { mimeType: 'image/png', filename: 'logo.png', body: { attachmentId: 'a2', size: 4000 } },
      { mimeType: 'application/vnd.ms-excel', filename: 'menu.xls', body: { attachmentId: 'a3', size: 9000 } },
      { mimeType: 'application/pdf', filename: 'huge.pdf', body: { attachmentId: 'a4', size: 20 * 1024 * 1024 } },
    ],
  });
  assert.deepEqual(
    files.map((f) => [f.file_name, f.mime_type]),
    [
      ['Invoice 12-22-26.pdf', 'application/pdf'],
      ['logo.png', 'image/png'],
    ]
  );
  assert.equal(docMime('scan.HEIC', ''), 'image/heic');
  assert.equal(docMime('notes.docx', 'application/msword'), null);
});

test('attachment names come back out of a stored email body', () => {
  assert.deepEqual(attachmentNamesFromBody('Hi\n\n[Attachments: Invoice.pdf, logo.png]'), ['Invoice.pdf', 'logo.png']);
  assert.deepEqual(attachmentNamesFromBody('No files here'), []);
});

test('a saved email file has a fixed path the upload form also accepts', () => {
  const customer = '3e299e2e-2341-435b-9a67-e3b38e21e962';
  const a = emailDocPath(customer, '1a260fb5dd35a3dc', 'Cravin Invoice (rev 2).pdf');
  assert.equal(a, emailDocPath(customer, '1a260fb5dd35a3dc', 'Cravin Invoice (rev 2).pdf'));
  assert.notEqual(a, emailDocPath(customer, '1a260fb5dd35a3dd', 'Cravin Invoice (rev 2).pdf'));
  assert.match(a, /^[0-9a-f-]{36}\/[0-9a-f-]{36}-[\w.\-]{1,120}$/i);
});

test("Claude's document list is checked", () => {
  assert.deepEqual(
    cleanDocuments([
      { file_name: ' Invoice.pdf ', kind: 'invoice' },
      { file_name: 'Invoice.pdf', kind: 'receipt' },
      { file_name: 'menu.pdf', kind: 'menu' },
      { file_name: 'Sign.png', kind: 'event_sign' },
      { file_name: 'Tax Exempt.pdf', kind: 'other' },
      { file_name: '', kind: 'invoice' },
    ]),
    [
      { file_name: 'Invoice.pdf', kind: 'invoice' },
      { file_name: 'Sign.png', kind: 'event_sign' },
      { file_name: 'Tax Exempt.pdf', kind: 'other' },
    ]
  );
  assert.deepEqual(cleanDocuments(undefined), []);
});
