// Completa o app.json: o google-services.json (Firebase, push no Android)
// entra pelo arquivo de ambiente GOOGLE_SERVICES_JSON no EAS ou pelo arquivo
// local ./google-services.json quando existe na pasta do app.

const fs = require("node:fs");
const path = require("node:path");

module.exports = ({ config }) => {
  const envFile = process.env.GOOGLE_SERVICES_JSON;
  const localFile = path.join(__dirname, "google-services.json");
  if (envFile) {
    config.android = { ...config.android, googleServicesFile: envFile };
  } else if (fs.existsSync(localFile)) {
    config.android = { ...config.android, googleServicesFile: "./google-services.json" };
  }
  return config;
};
