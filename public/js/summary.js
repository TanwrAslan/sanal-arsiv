/* ==================================== Kayit ozetini yeni pencerede acar */
const Summary = (() => {
  function open(personId) {
    const url = `summary.html?id=${encodeURIComponent(personId)}`;
    const win = window.open(url, `arsiv_ozet_${personId}`, 'width=980,height=860,menubar=no,toolbar=no');
    if (!win) {
      U.toast('Tarayıcı yeni pencereyi engelledi. Açılır pencere iznini verin.', 'warn', 6000);
      return null;
    }
    win.focus();
    return win;
  }
  return { open };
})();
