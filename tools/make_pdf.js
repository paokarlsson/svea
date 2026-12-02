// Skriver ut tools/ovningsblad.html till ovningsblad.pdf (A4).
//   node tools/make_pdf.js
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const root = path.resolve(__dirname, '..');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file://' + path.join(root, 'tools', 'ovningsblad.html'));
  await page.pdf({ path: path.join(root, 'ovningsblad.pdf'), format: 'A4', preferCSSPageSize: true, printBackground: true });
  await browser.close();
  console.log('skrev ovningsblad.pdf');
})();
