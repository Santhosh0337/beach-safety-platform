// Loaded only by the Windows test launcher, before MongoDB connects.
if (process.env.MONGODB_DB_NAME === 'beach_safety_phase11b_test' &&
    process.env.ALAI_USE_SYSTEM_DNS !== '1') {
  require('node:dns').setServers(['8.8.8.8', '1.1.1.1'])
}
