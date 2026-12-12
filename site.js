const root = document.documentElement;
const find = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const papers = all('.publication');
const menu = find('.menu');
const sky = find('.sky');
const theme = find('.theme');
const motion = find('.motion');
const profile = find('#about');
const translations = all('[data-zh], [data-zh-label]').map(element => ({
  element, english: element.textContent, label: element.getAttribute('aria-label')
}));

function localize(english, chinese) {
  return root.lang === 'zh-Hans' ? chinese : english;
}

function updateControls() {
  const dawn = root.dataset.sky === 'dawn';
  const isPaused = profile.classList.contains('paused');
  theme.ariaLabel = dawn ? localize('Switch to night', '切换到星夜') : localize('Switch to daylight', '切换到晨光');
  motion.ariaLabel = isPaused ? localize('Play sky animation', '播放星空动画') : localize('Pause sky animation', '暂停星空动画');
  find('meta[name="theme-color"]').content = dawn ? '#e8efff' : '#07112b';
}

find('.language').addEventListener('click', () => {
  const chinese = root.lang === 'en';
  root.lang = chinese ? 'zh-Hans' : 'en';
  for (const {element, english, label} of translations) {
    if (element.dataset.zh) element.textContent = chinese ? element.dataset.zh : english;
    if (element.dataset.zhLabel) element.ariaLabel = chinese ? element.dataset.zhLabel : label;
  }
  find('.bio[lang]').hidden = !chinese;
  find('.bio:not([lang])').hidden = chinese;
  updateControls();
  renderMetrics();
});
theme.addEventListener('click', () => {
  root.dataset.sky = root.dataset.sky === 'dawn' ? 'dusk' : 'dawn';
  try { localStorage.setItem('sky', root.dataset.sky); } catch {}
  updateControls();
});
motion.addEventListener('click', () => {
  profile.classList.toggle('paused');
  updateControls();
});
updateControls();
find('.tools').hidden = false;
motion.hidden = false;

// Only the small points of light move. The landscape remains still.
for (let i = 0; i < 55; i++) {
  const star = document.createElement('i');
  const glint = i % 8 === 0;
  if (glint) star.className = 'glint';
  star.style.left = Math.random() * 100 + '%';
  star.style.top = Math.random() * 78 + '%';
  star.style.setProperty('--size', (glint ? 7 : 1) + Math.random() * 1.7 + 'px');
  star.style.setProperty('--time', 1.7 + Math.random() * 3.4 + 's');
  star.style.setProperty('--delay', -Math.random() * 5 + 's');
  sky.append(star);
}

menu.addEventListener('click', () => {
  menu.ariaExpanded = String(menu.ariaExpanded !== 'true');
  if (menu.ariaExpanded === 'true') find('nav a').focus();
});
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) menu.ariaExpanded = 'false';
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.ariaExpanded === 'true') {
    menu.ariaExpanded = 'false';
    menu.focus();
  }
});

function selectTopic(topic) {
  for (const button of all('[data-filter]')) {
    button.setAttribute('aria-pressed', button.dataset.filter === topic);
  }
  for (const paper of papers) paper.hidden = topic !== 'all' && paper.dataset.topic !== topic;
}
for (const button of all('[data-filter]')) {
  button.addEventListener('click', () => selectTopic(button.dataset.filter));
}
find('.totals a').addEventListener('click', () => selectTopic('all'));
find('.filters').hidden = false;
window.addEventListener('hashchange', () => {
  const target = papers.find(paper => '#' + paper.id === location.hash);
  if (target?.hidden) {
    selectTopic('all');
    target.scrollIntoView();
  }
});

// The page, the daily snapshot and the public GitHub API can load in any order.
// Treat Scholar and repository dates independently, including genuine zeros.
const snapshots = {};
const currentStars = new Map();
const repoFor = paper => paper.querySelector('.repo')?.pathname.slice(1);
const validCount = n => Number.isSafeInteger(n) && n >= 0;
const number = n => n.toLocaleString('en-US');

function latest(id, field, date, repo) {
  let best;
  for (const source of [snapshots.local, snapshots.daily]) {
    const entry = id ? source?.papers?.[id] : source?.scholar;
    if (repo && entry?.repo !== repo) continue;
    if (validCount(entry?.[field]) && /^\d{4}-\d{2}-\d{2}$/.test(entry[date]) &&
        (!best || entry[date] >= best[date])) best = entry;
  }
  return best;
}

function showTotal(id, count) {
  if (!validCount(count)) return;
  const total = find(id);
  total.querySelector('strong').textContent = number(count);
  total.hidden = false;
}

function citationURL(entry) {
  if (/^\d+$/.test(entry.citedBy)) return 'https://scholar.google.com/scholar?cites=' + entry.citedBy;
  const url = new URL(find('#total-citations').href);
  if (/^EuOmru0AAAAJ:[\w-]+$/.test(entry.scholarId)) {
    url.searchParams.set('view_op', 'view_citation');
    url.searchParams.set('citation_for_view', entry.scholarId);
  }
  return url.href;
}

function renderMetrics() {
  const scholar = latest(null, 'citations', 'updated');
  if (scholar) {
    showTotal('#total-citations', scholar.citations);
    const date = find('#last-update time');
    date.textContent = date.dateTime = scholar.updated;
    find('#last-update').hidden = false;
  }
  const repos = new Map();
  for (const paper of papers) {
    const entry = latest(paper.id, 'citations', 'scholarUpdated');
    if (entry) {
      const link = paper.querySelector('.cites');
      link.querySelector('b').textContent = number(entry.citations);
      link.title = 'Google Scholar · ' + entry.scholarUpdated;
      link.href = citationURL(entry);
      link.hidden = false;
    }
    const repo = repoFor(paper);
    if (!repo) continue;
    const saved = latest(paper.id, 'stars', 'starsUpdated', repo);
    const stars = currentStars.get(repo) ?? saved?.stars;
    repos.set(repo, stars);
    if (validCount(stars)) {
      const link = paper.querySelector('.stars');
      link.querySelector('b').textContent = number(stars);
      link.ariaLabel = repo + ' · ' + number(stars) + ' GitHub stars';
      link.title = link.ariaLabel + (currentStars.has(repo) ? '' : ' · ' + saved.starsUpdated);
      link.hidden = false;
    }
  }
  const counts = [...repos.values()];
  if (counts.length && counts.every(validCount)) {
    showTotal('#total-stars', counts.reduce((a, b) => a + b, 0));
    find('#total-stars').title = localize('Stars across project repositories', '论文项目仓库的 Star 数之和') +
      ' · ' + [...repos.keys()].join(', ');
  }
}

async function getJSON(url) {
  try {
    const response = await fetch(url, {credentials: 'omit', referrerPolicy: 'no-referrer'});
    if (response.ok) return await response.json();
  } catch {
    // Blocked or offline sources must never clear an existing count.
  }
}

find('#paper-count').textContent = number(papers.length);
find('.totals').hidden = false;
const origin = 'https://raw.githubusercontent.com/YijingGuo-June/YijingGuo-June.github.io/';
const local = location.protocol === 'file:' ? origin + 'main/assets/metrics.json' : 'assets/metrics.json';
for (const [key, url] of Object.entries({local, daily: origin + 'metrics/assets/metrics.json'})) {
  getJSON(url).then(data => {
    if (!data) return;
    snapshots[key] = data;
    renderMetrics();
  });
}
for (const repo of new Set(papers.map(repoFor).filter(Boolean))) {
  getJSON('https://api.github.com/repos/' + repo).then(data => {
    if (data?.full_name !== repo || !validCount(data.stargazers_count)) return;
    currentStars.set(repo, data.stargazers_count);
    renderMetrics();
  });
}
