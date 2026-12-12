const languageToggle = document.querySelector('.language');
const translations = [...document.querySelectorAll('[data-zh], [data-zh-label], [data-zh-alt]')].map(element => ({
  element,
  english: element.dataset.zh === undefined ? null : element.innerHTML,
  label: element.getAttribute('aria-label'),
  alt: element.getAttribute('alt')
}));

function setLanguage(language) {
  document.documentElement.lang = language;
  const chinese = language === 'zh-Hans';
  for (const { element, english, label, alt } of translations) {
    if (english !== null) {
      if (chinese) element.textContent = element.dataset.zh;
      else element.innerHTML = english;
    }
    if (element.dataset.zhLabel) element.setAttribute('aria-label', chinese ? element.dataset.zhLabel : label);
    if (element.dataset.zhAlt) element.setAttribute('alt', chinese ? element.dataset.zhAlt : alt);
  }
}

languageToggle.addEventListener('click', () => {
  setLanguage(document.documentElement.lang === 'en' ? 'zh-Hans' : 'en');
});
languageToggle.hidden = false;

// Prefer the most recent valid snapshot for each metric independently.
const publications = [...document.querySelectorAll('article.publication')];
const counts = new Map();
const numberIsValid = n => Number.isSafeInteger(n) && n >= 0;

function updateCount(link, value, date, source) {
  if (!numberIsValid(value) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const previous = counts.get(link);
  if (previous && (previous.date > date || (previous.date === date && previous.source === 'daily'))) return false;
  counts.set(link, {date, source});
  link.lastElementChild.textContent = value.toLocaleString('en-US');
  return true;
}

function applySnapshot(data, source) {
  for (const paper of publications) {
    const entry = data?.papers?.[paper.id];
    if (!entry) continue;
    const cite = paper.querySelector('.cites');
    if (cite && updateCount(cite, entry.citations, entry.scholarUpdated, source)) {
      cite.title = 'Google Scholar · ' + entry.scholarUpdated;
      if (/^\d+$/.test(entry.citedBy)) {
        cite.href = 'https://scholar.google.com/scholar?cites=' + entry.citedBy;
      } else if (/^EuOmru0AAAAJ:[\w-]+$/.test(entry.scholarId)) {
        cite.href = 'https://scholar.google.com/citations?user=EuOmru0AAAAJ&view_op=view_citation&citation_for_view=' + encodeURIComponent(entry.scholarId);
      }
    }
    const stars = paper.querySelector('.stars');
    if (stars && !stars.dataset.live && stars.pathname === '/' + entry.repo &&
        updateCount(stars, entry.stars, entry.starsUpdated, source)) {
      stars.title = 'GitHub Stars · ' + entry.starsUpdated;
    }
  }
}

async function getJSON(url) {
  try {
    const response = await fetch(url, {credentials: 'omit', referrerPolicy: 'no-referrer'});
    if (response.ok) return await response.json();
  } catch {
    // Retain the last known values if the source is unavailable.
  }
}

if (location.protocol !== 'file:') {
  getJSON('assets/metrics.json').then(data => applySnapshot(data, 'local'));
}
getJSON('https://raw.githubusercontent.com/YijingGuo-June/YijingGuo-June.github.io/metrics/assets/metrics.json')
  .then(data => applySnapshot(data, 'daily'));

for (const link of document.querySelectorAll('.paper-links .stars')) {
  const repo = link.pathname.slice(1);
  getJSON('https://api.github.com/repos/' + repo).then(data => {
    if (data?.full_name !== repo || !numberIsValid(data.stargazers_count)) return;
    link.dataset.live = 'true';
    link.lastElementChild.textContent = data.stargazers_count.toLocaleString('en-US');
    link.title = 'GitHub Stars';
  });
}
