(function () {
    'use strict';

    // ============================================================
    // НАЛАШТУВАННЯ: вставте актуальний домен джерела (без / в кінці)
    // ============================================================
    var BASE_URL = 'https://uaflix.net';

    var PLUGIN_NAME = 'Online (Auto)';
    var PLUGIN_ID = 'online_autonomous';

    function logError(context, e) {
        var msg = '[OnlineAuto] ' + context + ': ' + ((e && e.message) ? e.message : String(e));
        console.log(msg);
        try {
            Lampa.Noty.show(msg);
        } catch (err) {}
    }

    function getNetwork() {
        return new Lampa.Reguest();
    }

    function normalizeUrl(url, base) {
        if (!url) return '';
        url = String(url).replace(/&amp;/g, '&').replace(/^\s+|\s+$/g, '');
        if (url.indexOf('//') === 0) return 'https:' + url;
        if (url.indexOf('http://') === 0 || url.indexOf('https://') === 0) return url;
        if (url.indexOf('/') === 0) return base.replace(/\/$/, '') + url;
        return base.replace(/\/$/, '') + '/' + url;
    }

    function extractQualities(url) {
        var qualities = {};
        var clean = url;
        var qreg = /\[(\d{3,4}p?)\]([^\s,\[\]]+)/g;
        var m;
        while ((m = qreg.exec(url)) !== null) {
            qualities[m[1]] = m[2];
            clean = m[2];
        }
        if (!Object.keys(qualities).length) {
            qualities['Auto'] = url;
        }
        return {
            qualities: qualities,
            best: clean
        };
    }

    function decodeFile(file) {
        if (!file) return '';
        file = String(file);
        if (file.indexOf('[{') === 0 || file.indexOf('http') === 0 || file.indexOf('//') === 0) return file;
        // PlayerJS інколи кодує file у base64 (префікс #0/#1/#2 або чистий base64)
        try {
            var a = file;
            if (a.charAt(0) === '#') a = a.substring(1);
            // спроба base64
            var decoded = '';
            if (typeof atob === 'function') {
                decoded = atob(a);
                if (decoded && (decoded.indexOf('[{') === 0 || decoded.indexOf('http') === 0)) return decoded;
            }
        } catch (e1) {}
        return file;
    }

    function parseFileParam(playerHtml) {
        // Шукаємо file: "..." або file:'...'
        var patterns = [
            /file\s*:\s*"(\[[\s\S]*?\])"\s*[,}]/,
            /file\s*:\s*'(\[[\s\S]*?\])'\s*[,}]/,
            /file\s*:\s*"((?:https?:)?\/\/[^"]+)"\s*[,}]/,
            /file\s*:\s*'((?:https?:)?\/\/[^']+)'\s*[,}]/,
            /"file"\s*:\s*"(\[[\s\S]*?\])"/,
            /"file"\s*:\s*'(\[[\s\S]*?\])'/
        ];
        var i, m;
        for (i = 0; i < patterns.length; i++) {
            m = playerHtml.match(patterns[i]);
            if (m && m[1]) return decodeFile(m[1]);
        }
        return '';
    }

    function parsePlayerItems(fileStr) {
        var items = [];
        if (!fileStr) return items;

        var trimmed = fileStr.replace(/^\s+|\s+$/g, '');
        if (trimmed.indexOf('http') === 0 || trimmed.indexOf('//') === 0) {
            items.push({
                title: 'Плеєр',
                file: trimmed
            });
            return items;
        }

        try {
            items = JSON.parse(trimmed);
            if (items && items.length !== undefined) return items;
        } catch (e1) {
            // Іноді рядок містить екрановані лапки або нестрогий JSON
            try {
                var fixed = trimmed.replace(/,\s*]/g, ']').replace(/,\s*}/g, '}');
                items = JSON.parse(fixed);
                if (items && items.length !== undefined) return items;
            } catch (e2) {
                throw new Error('Не вдалося розпарсити file: ' + e2.message);
            }
        }

        return items;
    }

    function playUrl(title, url, qualityMap, movie) {
        try {
            var playObj = {
                title: title,
                url: url,
                quality: qualityMap || {},
                timeline: {},
                card: movie,
                isonline: true
            };

            Lampa.Player.callback(function () {
                try {
                    Lampa.Controller.toggle('content');
                } catch (e) {}
            });

            Lampa.Player.play(playObj);
        } catch (e) {
            logError('Запуск відео', e);
        }
    }

    function showQualityAndPlay(title, fileUrl, movie) {
        try {
            var q = extractQualities(fileUrl);
            var keys = Object.keys(q.qualities);

            if (keys.length > 1) {
                var items = [];
                var i;
                for (i = 0; i < keys.length; i++) {
                    (function (key) {
                        items.push({
                            title: key,
                            quality: key,
                            url: q.qualities[key]
                        });
                    })(keys[i]);
                }

                Lampa.Select.show({
                    title: 'Якість',
                    items: items,
                    onSelect: function (item) {
                        playUrl(title, item.url, q.qualities, movie);
                    },
                    onBack: function () {
                        Lampa.Controller.toggle('content');
                    }
                });
            } else {
                playUrl(title, q.best, q.qualities, movie);
            }
        } catch (e) {
            logError('Вибір якості', e);
        }
    }

    function showEpisodes(seasonTitle, episodes, movie) {
        try {
            if (!episodes || !episodes.length) {
                Lampa.Noty.show('Серії не знайдено');
                return;
            }

            var items = [];
            var i;
            for (i = 0; i < episodes.length; i++) {
                (function (ep, index) {
                    var name = ep.title || ep.name || ('Серія ' + (index + 1));
                    items.push({
                        title: name,
                        episode: ep,
                        index: index
                    });
                })(episodes[i], i);
            }

            Lampa.Select.show({
                title: seasonTitle || 'Серії',
                items: items,
                onSelect: function (item) {
                    try {
                        var fileUrl = item.episode.file || item.episode.link || '';
                        if (!fileUrl) {
                            Lampa.Noty.show('Не знайдено посилання на серію');
                            return;
                        }
                        showQualityAndPlay((seasonTitle ? seasonTitle + ' - ' : '') + item.title, fileUrl, movie);
                    } catch (e) {
                        logError('Відкриття серії', e);
                    }
                },
                onBack: function () {
                    Lampa.Controller.toggle('content');
                }
            });
        } catch (e) {
            logError('Список серій', e);
        }
    }

    function showSeasons(voiceTitle, seasons, movie) {
        try {
            if (!seasons || !seasons.length) {
                Lampa.Noty.show('Сезони не знайдено');
                return;
            }

            // Якщо це список серій без сезонів (folder одразу з file)
            if (seasons[0] && (seasons[0].file || seasons[0].link) && !seasons[0].folder) {
                showEpisodes(voiceTitle, seasons, movie);
                return;
            }

            var items = [];
            var i;
            for (i = 0; i < seasons.length; i++) {
                (function (season, index) {
                    var name = season.title || season.name || ('Сезон ' + (index + 1));
                    items.push({
                        title: name,
                        season: season
                    });
                })(seasons[i], i);
            }

            Lampa.Select.show({
                title: voiceTitle || 'Сезони',
                items: items,
                onSelect: function (item) {
                    try {
                        var folder = item.season.folder || item.season.items || [];
                        if (!folder.length && (item.season.file || item.season.link)) {
                            showQualityAndPlay(item.title, item.season.file || item.season.link, movie);
                            return;
                        }
                        showEpisodes(item.title, folder, movie);
                    } catch (e) {
                        logError('Відкриття сезону', e);
                    }
                },
                onBack: function () {
                    Lampa.Controller.toggle('content');
                }
            });
        } catch (e) {
            logError('Список сезонів', e);
        }
    }

    function handlePlayerItems(items, movie, sourceTitle) {
        try {
            if (!items || !items.length) {
                Lampa.Noty.show('Плеєр не повернув даних');
                return;
            }

            // Випадок 1: один елемент з прямим file
            if (items.length === 1 && items[0] && (items[0].file || items[0].link) && !items[0].folder) {
                showQualityAndPlay(sourceTitle || items[0].title || 'Відтворення', items[0].file || items[0].link, movie);
                return;
            }

            // Випадок 2: один елемент з folder (сезони/серії)
            if (items.length === 1 && items[0] && items[0].folder) {
                showSeasons(items[0].title || sourceTitle, items[0].folder, movie);
                return;
            }

            // Випадок 3: кілька озвучок
            var voiceItems = [];
            var i;
            for (i = 0; i < items.length; i++) {
                (function (it, index) {
                    var name = it.title || it.name || ('Варіант ' + (index + 1));
                    voiceItems.push({
                        title: name,
                        item: it
                    });
                })(items[i], i);
            }

            Lampa.Select.show({
                title: 'Озвучка / варіант',
                items: voiceItems,
                onSelect: function (choice) {
                    try {
                        var it = choice.item;
                        if (it.folder) {
                            showSeasons(choice.title, it.folder, movie);
                        } else if (it.file || it.link) {
                            showQualityAndPlay(choice.title, it.file || it.link, movie);
                        } else {
                            Lampa.Noty.show('Невідомий формат даних плеєра');
                        }
                    } catch (e) {
                        logError('Вибір озвучки', e);
                    }
                },
                onBack: function () {
                    Lampa.Controller.toggle('content');
                }
            });
        } catch (e) {
            logError('Обробка даних плеєра', e);
        }
    }

    function parsePlayerIframe(iframeUrl, pageUrl, movie, sourceTitle) {
        var network = getNetwork();
        var url = normalizeUrl(iframeUrl, pageUrl);

        Lampa.Loading.start();

        network.native(url, function (html) {
            try {
                Lampa.Loading.stop();

                if (!html || typeof html !== 'string') {
                    Lampa.Noty.show('Порожня відповідь від плеєра');
                    return;
                }

                var fileStr = parseFileParam(html);
                if (!fileStr) {
                    // Додаткова спроба: інколи file без лапок або в іншому форматі
                    var m = html.match(/file\s*:\s*(\[[\s\S]*?\])\s*,\s*[a-zA-Z_]/);
                    if (m && m[1]) fileStr = m[1];
                }

                if (!fileStr) {
                    Lampa.Noty.show('Не вдалося знайти file у плеєрі');
                    console.log('[OnlineAuto] Player HTML snippet:', String(html).substring(0, 500));
                    return;
                }

                var items = parsePlayerItems(fileStr);
                handlePlayerItems(items, movie, sourceTitle);
            } catch (e) {
                Lampa.Loading.stop();
                logError('Парсинг плеєра', e);
            }
        }, function (err) {
            Lampa.Loading.stop();
            logError('Запит плеєра', err || 'network error');
        }, false, {
            dataType: 'text',
            headers: {
                'Referer': pageUrl,
                'User-Agent': navigator.userAgent
            }
        });
    }

    function parseMoviePage(pageUrl, movie) {
        var network = getNetwork();

        Lampa.Loading.start();

        network.native(pageUrl, function (html) {
            try {
                Lampa.Loading.stop();

                if (!html || typeof html !== 'string') {
                    Lampa.Noty.show('Порожня відповідь від сторінки фільму');
                    return;
                }

                var parser = new DOMParser();
                var doc = parser.parseFromString(html, 'text/html');

                var iframe = null;
                var selectors = [
                    'iframe[src*="ashdi"]',
                    'iframe[src*="tortuga"]',
                    'iframe[src*="zetvideo"]',
                    'iframe[src*="vidsrc"]',
                    'iframe[src*="alloha"]',
                    'iframe[src*="hdvb"]',
                    'iframe[data-src*="ashdi"]',
                    'iframe[data-src*="tortuga"]',
                    'iframe[data-src]',
                    '.video-responsive iframe',
                    '.player iframe',
                    'iframe'
                ];

                var i;
                for (i = 0; i < selectors.length; i++) {
                    var found = doc.querySelector(selectors[i]);
                    if (found) {
                        var src = found.getAttribute('src') || found.getAttribute('data-src') || '';
                        if (src && src.indexOf('about:blank') === -1) {
                            iframe = src;
                            break;
                        }
                    }
                }

                if (!iframe) {
                    Lampa.Noty.show('Iframe плеєра не знайдено на сторінці');
                    return;
                }

                var iframeUrl = normalizeUrl(iframe, pageUrl);
                parsePlayerIframe(iframeUrl, pageUrl, movie, movie.title || movie.name || 'Відео');
            } catch (e) {
                Lampa.Loading.stop();
                logError('Парсинг сторінки фільму', e);
            }
        }, function (err) {
            Lampa.Loading.stop();
            logError('Запит сторінки фільму', err || 'network error');
        }, false, {
            dataType: 'text',
            headers: {
                'Referer': BASE_URL + '/'
            }
        });
    }

    function searchMovie(movie) {
        try {
            if (BASE_URL === 'https://YOUR_DOMAIN_HERE' || !BASE_URL) {
                Lampa.Noty.show('Вкажіть домен джерела у змінній BASE_URL');
                return;
            }

            var title = movie.title || movie.name || '';
            var year = movie.year ? String(movie.year) : (movie.release_date ? String(movie.release_date).substring(0, 4) : '');
            if (!title) {
                Lampa.Noty.show('Немає назви для пошуку');
                return;
            }

            // Типовий DLE-пошук. За потреби замініть формат URL під ваш сайт.
            var query = encodeURIComponent(title);
            var searchUrl = BASE_URL + '/index.php?do=search&subaction=search&story=' + query;

            var network = getNetwork();
            Lampa.Loading.start();

            network.native(searchUrl, function (html) {
                try {
                    Lampa.Loading.stop();

                    if (!html || typeof html !== 'string') {
                        Lampa.Noty.show('Порожня відповідь від пошуку');
                        return;
                    }

                    var parser = new DOMParser();
                    var doc = parser.parseFromString(html, 'text/html');

                    // Збираємо посилання. Селектори можуть відрізнятися залежно від сайту.
                    var anchors = doc.querySelectorAll('a.short-img, .short-title a, .movie-title a, .th-title a, .sres-wrap h2 a, a[href*="/films/"], a[href*="/serials/"]');
                    var results = [];
                    var seen = {};
                    var i;

                    for (i = 0; i < anchors.length; i++) {
                        var a = anchors[i];
                        var href = a.getAttribute('href') || '';
                        var text = (a.textContent || '').replace(/^\s+|\s+$/g, '');

                        if (!href) continue;
                        href = normalizeUrl(href, BASE_URL);

                        // Відсікаємо службові посилання
                        if (href.indexOf(BASE_URL) !== 0) continue;
                        if (href.indexOf('/xfsearch/') !== -1) continue;
                        if (href.indexOf('/year/') !== -1) continue;
                        if (href.indexOf('/genre/') !== -1) continue;
                        if (seen[href]) continue;
                        if (!text) continue;

                        seen[href] = true;
                        results.push({
                            title: text,
                            url: href
                        });
                    }

                    // Fallback: якщо специфічні селектори не спрацювали, беремо заголовні посилання
                    if (!results.length) {
                        var fallback = doc.querySelectorAll('a');
                        for (i = 0; i < fallback.length; i++) {
                            var fa = fallback[i];
                            var fhref = normalizeUrl(fa.getAttribute('href') || '', BASE_URL);
                            var ftext = (fa.textContent || '').replace(/^\s+|\s+$/g, '');
                            if (!fhref || seen[fhref]) continue;
                            if (fhref.indexOf(BASE_URL) !== 0) continue;
                            if (ftext.length < 3) continue;
                            // Проста евристика: посилання містить slug і схоже на матеріал
                            if (fhref.indexOf('.html') === -1 && fhref.split('/').length < 4) continue;
                            if (ftext.toLowerCase().indexOf(title.toLowerCase().substring(0, Math.min(4, title.length))) === -1) continue;
                            seen[fhref] = true;
                            results.push({ title: ftext, url: fhref });
                            if (results.length >= 20) break;
                        }
                    }

                    if (!results.length) {
                        Lampa.Noty.show('Нічого не знайдено: ' + title + (year ? (' (' + year + ')') : ''));
                        return;
                    }

                    // Якщо результат один - відкриваємо одразу
                    if (results.length === 1) {
                        parseMoviePage(results[0].url, movie);
                        return;
                    }

                    // Пріоритезуємо результати з роком у назві (якщо рік відомий)
                    var sorted = [];
                    var rest = [];
                    for (i = 0; i < results.length; i++) {
                        if (year && results[i].title.indexOf(year) !== -1) {
                            sorted.push(results[i]);
                        } else {
                            rest.push(results[i]);
                        }
                    }
                    results = sorted.concat(rest);

                    var selectItems = [];
                    for (i = 0; i < results.length; i++) {
                        (function (r) {
                            selectItems.push({
                                title: r.title,
                                url: r.url
                            });
                        })(results[i]);
                    }

                    Lampa.Select.show({
                        title: 'Знайдено: ' + title,
                        items: selectItems,
                        onSelect: function (item) {
                            parseMoviePage(item.url, movie);
                        },
                        onBack: function () {
                            Lampa.Controller.toggle('content');
                        }
                    });
                } catch (e) {
                    Lampa.Loading.stop();
                    logError('Парсинг результатів пошуку', e);
                }
            }, function (err) {
                Lampa.Loading.stop();
                logError('Запит пошуку', err || 'network error');
            }, false, {
                dataType: 'text',
                headers: {
                    'Referer': BASE_URL + '/'
                }
            });
        } catch (e) {
            logError('Пошук', e);
        }
    }

    function addButton(e) {
        if (!e || !e.object || !e.object.activity) return;
        if (e.type && e.type !== 'complite' && e.type !== 'build') return;

        try {
            var render = e.object.activity.render();
            if (!render || !render.length) return;

            var movie = (e.data && e.data.movie) ? e.data.movie : (e.object.card || null);
            if (!movie) return;

            if (render.find('.view--' + PLUGIN_ID).length) return;

            var btn = $('<div class="full-start__button selector view--' + PLUGIN_ID + '" style="display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; margin: 12px 15px; background: rgba(255,255,255,0.18); border-radius: 10px; font-weight: bold; color: #fff; cursor: pointer;">' +
                '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>' +
                '<span>' + PLUGIN_NAME + '</span>' +
            '</div>');

            btn.on('hover:enter click', function () {
                try {
                    searchMovie(movie);
                } catch (err) {
                    logError('Клік по кнопці', err);
                }
            });

            // 1. Якщо є видимий блок кнопок — вставляємо туди
            var container = render.find('.full-start-new__buttons, .full-start__buttons').filter(':visible').first();
            if (container.length) {
                container.append(btn);
                return;
            }

            // 2. Вставляємо перед описом "Подробно" або в тіло прокрутки картки
            var descr = render.find('.full-descr, .full-start-new__title, .full-start__title').first();
            if (descr.length) {
                descr.before(btn);
            } else {
                render.find('.scroll__body').first().prepend(btn);
            }
        } catch (e2) {
            logError('Додавання кнопки', e2);
        }
    }

    function startPlugin() {
        try {
            if (window['plugin_' + PLUGIN_ID + '_ready']) return;
            window['plugin_' + PLUGIN_ID + '_ready'] = true;

            Lampa.Listener.follow('full', function (e) {
                addButton(e);
            });

            // Тестове повідомлення, щоб ви бачили, що свіжа версія плагіна завантажилася
            if (Lampa.Noty) Lampa.Noty.show(PLUGIN_NAME + ' активовано!');
        } catch (e) {
            logError('Ініціалізація плагіна', e);
        }
    }

    if (window.appready) {
        startPlugin();
    } else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') startPlugin();
        });
    }

})();
    }
    function startPlugin() {
        try {
            if (window['plugin_' + PLUGIN_ID + '_ready']) return;
            window['plugin_' + PLUGIN_ID + '_ready'] = true;

            Lampa.Listener.follow('full', function (e) {
                addButton(e);
            });

            console.log('[OnlineAuto] Plugin started');
        } catch (e) {
            logError('Ініціалізація плагіна', e);
        }
    }

    // Реєстрація плагіна в Lampa
    if (window.appready) {
        startPlugin();
    } else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') startPlugin();
        });
    }

})();
