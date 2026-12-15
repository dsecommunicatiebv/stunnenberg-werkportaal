const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

function loadMailScripts() {
 const context = vm.createContext({URL, URLSearchParams, TextEncoder, btoa,
  crypto: require('node:crypto').webcrypto, esc: value => String(value)});
 for (const script of ['mail-routing', 'quote-mail-file', 'completion-mail']) {
  vm.runInContext(readFileSync('web/'+script+'.js', 'utf8'), context);
 }
 return vm.runInContext('({MailRouting, QuoteMailFile, CompletionMail})', context);
}

test('Outlook drafts and mail links only address the test mailbox', () => {
 const {MailRouting, QuoteMailFile, CompletionMail} = loadMailScripts();
 const message = {
  to: 'client@example.test', cc: 'copy@example.test', bcc: 'audit@example.test',
  subject: 'Een test', body: 'Testtekst', html: '<p>Testtekst</p>', attachments: []
 };
 for (const content of [QuoteMailFile.eml(message), CompletionMail.eml(message, new Uint8Array([0]))]) {
  const headers = content.split('\r\n\r\n')[0];
  assert.match(headers, /\r\nTo: info@stunnenberg\.nl\r\n/);
  assert.doesNotMatch(headers, /example\.test|\r\nB?Cc:/i);
  const subject = [...headers.matchAll(/=\?UTF-8\?B\?([^?]+)\?=/g)]
   .map(([, word]) => Buffer.from(word, 'base64').toString('utf8')).join('');
  assert.equal(subject, '[TEST] Een test');
 }
 const outlook = new URL(CompletionMail.outlookUrl(message));
 assert.equal(outlook.searchParams.get('to'), 'info@stunnenberg.nl');
 assert.equal(outlook.searchParams.get('subject'), '[TEST] Een test');
 assert.doesNotMatch(outlook.href, /example\.test|[?&]b?cc=/i);
 const mailto = decodeURIComponent(MailRouting.mailto(message));
 assert.match(mailto, /^mailto:info@stunnenberg\.nl\?/);
 assert.doesNotMatch(mailto, /example\.test|[?&]b?cc=/i);
 assert.equal(message.to, 'client@example.test');
});
