'use strict';
(async () => {
    await SeatKeeperI18n.init(browser);
    const apply = () => SeatKeeperI18n.apply();
    apply(); SeatKeeperI18n.subscribe(apply);
    document.getElementById('settings').addEventListener('click', async () => {
        try { await browser.runtime.openOptionsPage(); window.close(); }
        catch (_) { document.getElementById('error').textContent = SeatKeeperI18n.t('openError'); }
    });
})().catch(error => { document.getElementById('error').textContent = SeatKeeperI18n.t('loadError'); console.error(error); });
