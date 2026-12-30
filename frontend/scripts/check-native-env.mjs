// Native builds load the web app from the phone, so the API must be an
// absolute URL. A relative /api would point at the WebView itself.
const apiUrl = process.env.VITE_API_URL || '';

if (!/^https?:\/\//i.test(apiUrl)) {
    console.error('Set VITE_API_URL to your backend API URL before a native build.');
    console.error('Example (PowerShell):');
    console.error('  $env:VITE_API_URL="https://pms.example.com/api"; npm run native:sync');
    process.exit(1);
}
