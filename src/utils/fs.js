const fs = require('fs');
const path = require('path');

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function projectRoot() {
  return path.resolve(__dirname, '..', '..');
}

function outputDir() {
  return path.join(projectRoot(), 'output');
}

function screenshotsDir() {
  return path.join(projectRoot(), 'screenshots');
}

function ensureOutputDirs() {
  ensureDir(outputDir());
  ensureDir(screenshotsDir());
}

function writeJson(filePath, data) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

module.exports = {
  ensureDir,
  projectRoot,
  outputDir,
  screenshotsDir,
  ensureOutputDirs,
  writeJson
};
