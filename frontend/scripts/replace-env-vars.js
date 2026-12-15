const fs = require('fs');
const path = require('path');

// 環境変数ファイルの読み込み
function loadEnvFile(envFile) {
  const envPath = path.join(__dirname, '..', envFile);
  if (!fs.existsSync(envPath)) {
    return {};
  }

  const envContent = fs.readFileSync(envPath, 'utf8');
  const envVars = {};

  envContent.split('\n').forEach(line => {
    const trimmedLine = line.trim();
    if (trimmedLine && !trimmedLine.startsWith('#')) {
      const [key, ...valueParts] = trimmedLine.split('=');
      if (key && valueParts.length > 0) {
        envVars[key] = valueParts.join('=');
      }
    }
  });

  return envVars;
}

// 環境変数の読み込み（本番環境優先）
const envVars = {
  ...loadEnvFile('.env'),
  ...loadEnvFile('.env.production'),
};

// landing.htmlのパス
const landingHtmlPath = path.join(__dirname, '..', 'dist', 'landing.html');

if (!fs.existsSync(landingHtmlPath)) {
  console.log('landing.html not found, skipping env var replacement');
  process.exit(0);
}

// landing.htmlの読み込み
let landingHtml = fs.readFileSync(landingHtmlPath, 'utf8');

// 環境変数の置換
Object.keys(envVars).forEach(key => {
  if (key.startsWith('VITE_')) {
    const placeholder = `%${key}%`;
    const value = envVars[key];
    landingHtml = landingHtml.replace(new RegExp(placeholder, 'g'), value);
  }
});

// 置換後のファイル書き込み
fs.writeFileSync(landingHtmlPath, landingHtml);

console.log('Environment variables replaced in landing.html');