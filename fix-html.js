const fs = require('fs');
let content = fs.readFileSync('utils/html.ts', 'utf-8');
content = content.replace(
  "          if (exportGroup.children.length === 0) {",
  "          exportGroup.updateMatrixWorld(true);\n          if (exportGroup.children.length === 0) {"
);
fs.writeFileSync('utils/html.ts', content);
