'use strict';
document.getElementById('settings').addEventListener('click', async () => {
    try { await browser.runtime.openOptionsPage(); window.close(); }
    catch (error) { document.getElementById('error').textContent = 'Nie udało się otworzyć ustawień: ' + error.message; }
});
