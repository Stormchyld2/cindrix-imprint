# Rendering prototype

Node 22.12+ required. From repository root:

```sh
npm install
npm test
npm run build:pdf
npm run preview
```

Output: exports/prototype.pdf. First installation may require network access for dependencies and browser provisioning. The fixture uses temporary CSS, US Letter and synthetic text; none is approved artwork or a final print profile. The GitHub Actions workflow attempts a real PDF render and publishes the result as an artifact. The desktop UI is not part of this prototype.
