(() => {
  const cloud = window.VeerSeemCloud;
  if (!cloud?.isConfigured()) return;

  async function loadAnnouncement() {
    let announcement = document.getElementById('siteAnnouncement');
    if (!announcement) {
      announcement = document.createElement('div');
      announcement.className = 'page-note';
      announcement.setAttribute('role', 'status');
      announcement.hidden = true;
      document.querySelector('.page-wrap')?.prepend(announcement);
    }
    if (!announcement) return;
    try {
      const value = await cloud.getAnnouncement();
      announcement.textContent = value;
      announcement.hidden = !value;
    } catch (error) {
      console.warn('Could not load the site announcement.', error);
    }
  }

  loadAnnouncement();
  if (!/\/index\.html$/.test(location.pathname) && location.pathname !== '/') {
    cloud.restore()
      .then(profile => profile && cloud.trackVisit(location.pathname))
      .catch(error => console.warn('Could not restore the signed-in visit tracker.', error));
  }
})();
