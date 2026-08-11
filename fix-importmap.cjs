const fs = require('fs');
let content = fs.readFileSync('utils/html.ts', 'utf-8');

const importMapCode = `
  const importMap = \`
    <script type="importmap">
      {
        "imports": {
          "three": "https://unpkg.com/three@0.160.0/build/three.module.js",
          "three/addons/": "https://unpkg.com/three@0.160.0/examples/jsm/"
        }
      }
    </script>
  \`;
  if (!html.includes('type="importmap"')) {
    if (html.toLowerCase().includes('</head>')) {
      html = html.replace(/<\\/head>/i, \`\${importMap}</head>\`);
    } else {
      html = importMap + html;
    }
  }
`;

content = content.replace(
  "  const exporterScript = `",
  importMapCode + "\n  const exporterScript = `"
);

fs.writeFileSync('utils/html.ts', content);
