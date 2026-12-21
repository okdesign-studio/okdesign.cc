/**
 * Аналитика и согласие на cookie.
 * - Google Analytics загружается только после согласия посетителя.
 * - Клики по контактам: события click_email, click_whatsapp, click_telegram.
 * - Отправка формы: событие generate_lead. В письмо добавляется источник визита.
 * Подключается в <head> каждой страницы вместе с assets/css/okd-consent.css.
 */
(function () {
    "use strict";

    var GA_ID = "G-YNVEXC6D7K";
    var CONSENT_KEY = "okd.consent";
    var SOURCE_KEY = "okd.source";
    var ASK_AGAIN_MS = 180 * 24 * 3600 * 1000; // через полгода спрашиваем снова
    var UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];

    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () {
        window.dataLayer.push(arguments);
    };

    function read(storage, key) {
        try {
            return JSON.parse(window[storage].getItem(key) || "null");
        } catch (e) {
            return null;
        }
    }
    function write(storage, key, value) {
        try {
            if (value === null) window[storage].removeItem(key);
            else window[storage].setItem(key, JSON.stringify(value));
        } catch (e) {
            /* хранилище закрыто: баннер просто появится снова */
        }
    }

    /* Согласие
    -------------------------------------------------------------------------*/
    var sessionChoice = null; // ответ на этой странице, если хранилище закрыто

    function choice() {
        var saved = read("localStorage", CONSENT_KEY);
        if (saved && typeof saved.analytics === "boolean" && Date.now() - saved.at < ASK_AGAIN_MS) return saved.analytics;
        return sessionChoice;
    }

    var loaded = false;
    function startAnalytics() {
        window["ga-disable-" + GA_ID] = false;
        if (loaded) return;
        loaded = true;
        window.gtag("js", new Date());
        window.gtag("config", GA_ID);
        var s = document.createElement("script");
        s.async = true;
        s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
        document.head.appendChild(s);
    }

    function stopAnalytics() {
        window["ga-disable-" + GA_ID] = true;
        write("sessionStorage", SOURCE_KEY, null);
        document.cookie.split(";").forEach(function (c) {
            var name = c.split("=")[0].trim();
            if (!/^_ga(_|$)/.test(name)) return;
            var gone = name + "=; Max-Age=0; path=/";
            document.cookie = gone;
            document.cookie = gone + "; domain=" + location.hostname;
            document.cookie = gone + "; domain=." + location.hostname.replace(/^www\./, "");
        });
    }

    function track(name, params) {
        if (choice() === true) window.gtag("event", name, params || {});
    }

    /* Источник визита
    -------------------------------------------------------------------------*/
    function currentSource() {
        var query = new URLSearchParams(location.search);
        var utm = UTM.map(function (k) {
            return query.get(k);
        });
        var host = "";
        try {
            host = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : "";
        } catch (e) {
            host = "";
        }
        var internal = host === location.hostname.replace(/^www\./, "");
        var tagged = utm.filter(Boolean).join(" / ");
        return {
            source: tagged || (internal ? "" : host || "direct"),
            page: location.pathname
        };
    }

    // Первый источник визита. Между страницами хранится только при согласии.
    var landing = currentSource();
    function visitSource() {
        return read("sessionStorage", SOURCE_KEY) || landing;
    }
    function keepSource() {
        if (landing.source && !read("sessionStorage", SOURCE_KEY)) write("sessionStorage", SOURCE_KEY, landing);
    }

    if (choice() === true) {
        keepSource();
        startAnalytics();
    }

    /* Баннер
    -------------------------------------------------------------------------*/
    var banner = null;

    function answer(allowed) {
        sessionChoice = allowed;
        write("localStorage", CONSENT_KEY, { analytics: allowed, at: Date.now() });
        if (allowed) {
            keepSource();
            startAnalytics();
        } else {
            stopAnalytics();
        }
        if (banner) banner.remove();
        banner = null;
    }

    function showBanner() {
        if (banner) return;
        banner = document.createElement("section");
        banner.className = "okd-consent";
        banner.setAttribute("aria-label", "Cookie settings");
        banner.innerHTML =
            '<p class="okd-consent_title"><span class="br-dot"></span>COOKIES</p>' +
            '<p class="okd-consent_text">With your permission, we use analytics cookies to see which pages and platforms bring people here. ' +
            'The site works the same either way. <a href="/privacy.html">Privacy</a></p>' +
            '<div class="okd-consent_actions">' +
            '<button type="button" data-okd-answer="no">DECLINE</button>' +
            '<button type="button" data-okd-answer="yes">ACCEPT</button>' +
            "</div>";
        banner.addEventListener("click", function (e) {
            var btn = e.target.closest("[data-okd-answer]");
            if (btn) answer(btn.getAttribute("data-okd-answer") === "yes");
        });
        document.body.appendChild(banner);
    }

    /* Контакты и форма
    -------------------------------------------------------------------------*/
    function contactEvent(href) {
        if (/^mailto:/i.test(href)) return "click_email";
        if (/^https?:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(href)) return "click_whatsapp";
        if (/^https?:\/\/t\.me\//i.test(href)) return "click_telegram";
        return "";
    }

    document.addEventListener("click", function (e) {
        var target = e.target.closest ? e.target : null;
        if (!target) return;
        if (target.closest("[data-cookie-settings]")) {
            e.preventDefault();
            showBanner();
            banner.querySelector("button").focus();
            return;
        }
        var link = target.closest("a[href]");
        var name = link && contactEvent(link.getAttribute("href"));
        if (name) track(name);
    });

    function addField(form, name, value) {
        var input = form.querySelector('input[type="hidden"][name="' + name + '"]');
        if (!input) {
            input = document.createElement("input");
            input.type = "hidden";
            input.name = name;
            form.appendChild(input);
        }
        input.value = value;
    }

    document.addEventListener("submit", function (e) {
        if (!e.target.matches("form.form-cta")) return;
        var from = visitSource();
        addField(e.target, "visit_source", from.source || "unknown");
        addField(e.target, "first_page", from.page);
        track("generate_lead", { form_name: "contact", transport_type: "beacon" });
    }, true);

    function ready() {
        if (choice() === null) showBanner();
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready);
    else ready();
})();
