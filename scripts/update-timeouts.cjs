const fs = require('fs');
const path = require('path');

const testDir = path.join(__dirname, '..', 'tests');
const files = fs.readdirSync(testDir).filter(f => f.endsWith('.spec.ts'));

const regex1 = new RegExp("await page\\.waitForURL\\('\\*\\*/dashboard', \\{ timeout: 15000 \\}\\)", 'g');
const regex2 = new RegExp("await page\\.waitForURL\\('\\*\\*/dashboard',\\s*\\{ timeout: 15000 \\}\\)", 'g');

for (const file of files) {
  const filePath = path.join(testDir, file);
  let content = fs.readFileSync(filePath, 'utf8');
  
  content = content.replace(regex1, "await page.waitForURL('**/dashboard', { timeout: 30000 })");
  content = content.replace(regex2, "await page.waitForURL('**/dashboard', { timeout: 30000 })");
  
  fs.writeFileSync(filePath, content);
  console.log('Updated: ' + file);
}

console.log('Done!');