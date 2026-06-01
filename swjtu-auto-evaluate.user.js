// ==UserScript==
// @name         西南交大课程评价自动填写
// @namespace    http://tampermonkey.net/
// @version      1.2
// @description  一键自动完成 jwc.swjtu.edu.cn 课程评价，默认全选 5 分
// @author       zzz
// @match        https://jwc.swjtu.edu.cn/*
// @match        http://jwc.swjtu.edu.cn/*
// @grant        none
// @run-at       document-start
// @noframes     false
// ==/UserScript==

(function () {
    'use strict';

    if (window.__SWJTU_EVAL_LOADED__) return;
    window.__SWJTU_EVAL_LOADED__ = true;

    const CONFIG = {
        STORAGE_KEY_RUNNING: 'SWJTU_AF_RUNNING',
        STORAGE_KEY_QUEUE: 'SWJTU_AF_QUEUE',
        STORAGE_KEY_STATE: 'SWJTU_AF_STATE',

        DELAY_LIST_JUMP: 1000,
        DELAY_SUBMIT_FAST: 50,
        DELAY_MIN_STAY_MS: 3 * 60 * 1000,
        DELAY_BACK_CLICK: 500,

        SEL_RADIO_5: 'input[type="radio"][score="5.0"]',
        SEL_TEXTAREA: 'textarea',
        SEL_SUBMIT: 'input[value="提交"], button[value="提交"], input[type="button"], input[type="submit"], button[onclick*="Submit"], a[onclick*="Submit"]',
        SEL_BACK_LINK: 'a[href*="history.go(-1)"]',

        TEXT_ASK_START: '确定开始全自动评价吗？\n脚本会尝试绕过最小填写时间限制。',
        TEXT_ERROR_SIG: '参数错误',

        LIST_URL: 'https://jwc.swjtu.edu.cn/vatuu/AssessAction?setAction=list',

        COMMENTS: [
            '老师授课认真负责，知识点讲解清晰，课堂重点突出，作业安排合理',
            '课程内容充实，收获良多，建议后续继续保持当前节奏',
            '无',
            '暂无建议'
        ]
    };

    const Utils = {
        sleep: (ms) => new Promise((res) => setTimeout(res, ms)),

        log: (msg) => {
            console.log(`[SWJTU-Eval] ${msg}`);
            UI.appendLog(msg);
        },

        getRoot: () => document.body || document.documentElement,

        State: {
            isRunning: () => sessionStorage.getItem(CONFIG.STORAGE_KEY_RUNNING) === 'true',
            setRunning: (val) => sessionStorage.setItem(CONFIG.STORAGE_KEY_RUNNING, val),
            getQueue: () => JSON.parse(sessionStorage.getItem(CONFIG.STORAGE_KEY_QUEUE) || '[]'),
            setQueue: (arr) => sessionStorage.setItem(CONFIG.STORAGE_KEY_QUEUE, JSON.stringify(arr)),
            getStatus: () => sessionStorage.getItem(CONFIG.STORAGE_KEY_STATE) || 'IDLE',
            setStatus: (val) => sessionStorage.setItem(CONFIG.STORAGE_KEY_STATE, val),
            reset: () => {
                sessionStorage.removeItem(CONFIG.STORAGE_KEY_QUEUE);
                sessionStorage.removeItem(CONFIG.STORAGE_KEY_STATE);
                sessionStorage.setItem(CONFIG.STORAGE_KEY_RUNNING, 'false');
            }
        },

        PageType: {
            isFramework: () => /UserFramework/i.test(location.href),
            isList: () =>
                /setAction=list/i.test(location.href) &&
                !/setAction=listOthers/i.test(location.href),
            isDetail: () => /setAction=viewAssess/i.test(location.href),
            hasListContent: () => !!document.querySelector('a[href*="viewAssess"]'),
            hasFormContent: () => !!document.querySelector(CONFIG.SEL_RADIO_5),
            isError: () =>
                (document.body && document.body.innerText.includes(CONFIG.TEXT_ERROR_SIG)) ||
                (document.querySelector(CONFIG.SEL_BACK_LINK) && !document.querySelector('#answerForm'))
        }
    };

    const UI = {
        panelId: 'swjtu-af-panel',
        styleId: 'swjtu-af-style',

        ensureStyle: () => {
            if (document.getElementById(UI.styleId)) return;
            const style = document.createElement('style');
            style.id = UI.styleId;
            style.textContent = `
                #${UI.panelId} {
                    position: fixed !important;
                    top: 12px !important;
                    left: 12px !important;
                    width: 260px !important;
                    background: #fff !important;
                    border: 2px solid #ff6600 !important;
                    box-shadow: 0 6px 24px rgba(0,0,0,0.25) !important;
                    border-radius: 6px !important;
                    padding: 14px !important;
                    z-index: 2147483647 !important;
                    font-family: 'Microsoft YaHei', sans-serif !important;
                    font-size: 13px !important;
                    color: #333 !important;
                }
                .swjtu-af-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; border-bottom: 1px solid #eee; padding-bottom: 5px; }
                .swjtu-af-title { font-weight: bold; color: #1488F5; font-size: 14px; }
                .swjtu-af-close { cursor: pointer; font-size: 18px; color: #999; line-height: 1; padding: 0 4px; }
                .swjtu-af-close:hover { color: #333; }
                .swjtu-af-btn {
                    display: block; width: 100%; padding: 10px 0; margin-bottom: 8px;
                    background: #1488F5; color: white; border: none; border-radius: 4px;
                    cursor: pointer; font-size: 13px; font-weight: bold;
                }
                .swjtu-af-btn:hover { opacity: 0.9; }
                .swjtu-af-btn.stop { background: #e74c3c; }
                .swjtu-af-btn.scnd { background: #f8f9fa; color: #333; border: 1px solid #ddd; font-weight: normal; }
                #swjtu-af-log {
                    height: 80px; overflow-y: auto; background: #f8f9fa;
                    border: 1px solid #eee; padding: 5px; color: #555;
                    font-size: 11px; margin-top: 5px; text-align: left;
                }
            `;
            (document.head || document.documentElement).appendChild(style);
        },

        init: () => {
            UI.ensureStyle();
            if (document.getElementById(UI.panelId)) {
                document.getElementById(UI.panelId).style.display = 'block';
                return;
            }
            const div = document.createElement('div');
            div.id = UI.panelId;
            Utils.getRoot().appendChild(div);
        },

        close: () => {
            const el = document.getElementById(UI.panelId);
            if (el) el.style.display = 'none';
        },

        bindClose: () => {
            const btn = document.getElementById('swjtu-af-close');
            if (btn) btn.onclick = UI.close;
        },

        renderRunning: (queueLen, statusTxt) => {
            const panel = document.getElementById(UI.panelId);
            panel.innerHTML = `
                <div class="swjtu-af-header">
                    <span class="swjtu-af-title">🤖 自动评价运行中</span>
                    <span class="swjtu-af-close" id="swjtu-af-close">×</span>
                </div>
                <div>剩余课程: <b>${queueLen}</b></div>
                <div>状态: ${statusTxt}</div>
                <div id="swjtu-af-log"></div>
                <button class="swjtu-af-btn stop" id="swjtu-af-stop">⏹ 停止</button>
            `;
            document.getElementById('swjtu-af-stop').onclick = () => {
                Utils.State.reset();
                location.reload();
            };
            UI.bindClose();
        },

        renderFramework: () => {
            const panel = document.getElementById(UI.panelId);
            panel.innerHTML = `
                <div class="swjtu-af-header">
                    <span class="swjtu-af-title">✨ 课程评价助手 v1.2</span>
                    <span class="swjtu-af-close" id="swjtu-af-close">×</span>
                </div>
                <div style="color:#666;font-size:12px;line-height:1.6;margin-bottom:10px;">
                    面板在<strong>浏览器左上角</strong>。当前是外框架页，请点下面按钮在新标签打开列表页。
                </div>
                <button class="swjtu-af-btn" id="swjtu-af-open-list">📋 打开评价列表页（新标签）</button>
                <button class="swjtu-af-btn scnd" id="swjtu-af-start-here">🚀 在此页直接开始</button>
                <div style="color:#888;font-size:11px;margin-top:4px;">「直接开始」= 当前页跳转列表并自动评价</div>
                <div id="swjtu-af-log"></div>
            `;
            document.getElementById('swjtu-af-open-list').onclick = () => {
                window.open(CONFIG.LIST_URL, '_blank');
            };
            document.getElementById('swjtu-af-start-here').onclick = () => {
                if (confirm(CONFIG.TEXT_ASK_START)) {
                    Utils.State.setRunning('true');
                    sessionStorage.removeItem(CONFIG.STORAGE_KEY_QUEUE);
                    window.location.href = CONFIG.LIST_URL;
                }
            };
            UI.bindClose();
        },

        renderIdle: (mode) => {
            const panel = document.getElementById(UI.panelId);
            let buttonsHtml = '';

            if (mode === 'list') {
                buttonsHtml = `<button class="swjtu-af-btn" id="swjtu-af-start">🚀 开始全自动评价</button>`;
            } else if (mode === 'detail') {
                buttonsHtml = `<button class="swjtu-af-btn scnd" id="swjtu-af-one">⚡ 仅填写当前页</button>`;
            }

            panel.innerHTML = `
                <div class="swjtu-af-header">
                    <span class="swjtu-af-title">✨ 课程评价助手 v1.2</span>
                    <span class="swjtu-af-close" id="swjtu-af-close">×</span>
                </div>
                ${buttonsHtml}
                <div style="color:#888;font-size:11px;margin-top:4px;">默认全选 5 分 + 自动填评语</div>
                <div id="swjtu-af-log"></div>
            `;

            const startBtn = document.getElementById('swjtu-af-start');
            if (startBtn) {
                startBtn.onclick = () => {
                    if (confirm(CONFIG.TEXT_ASK_START)) {
                        Utils.State.setRunning('true');
                        sessionStorage.removeItem(CONFIG.STORAGE_KEY_QUEUE);
                        location.reload();
                    }
                };
            }

            const oneBtn = document.getElementById('swjtu-af-one');
            if (oneBtn) {
                oneBtn.onclick = async () => {
                    await Actions.fillForm();
                    oneBtn.innerText = '✅ 已填写，请手动提交';
                };
            }

            UI.bindClose();
        },

        appendLog: (txt) => {
            const el = document.getElementById('swjtu-af-log');
            if (el) el.innerHTML = `<div>&gt; ${txt}</div>` + el.innerHTML;
        }
    };

    const Actions = {
        scanCourses: () => {
            const links = Array.from(
                document.querySelectorAll(
                    'a[href*="setAction=viewAssess"], a[href*="viewAssess"], a[onclick*="viewAssess"]'
                )
            )
                .filter((a) => {
                    const box = a.getBoundingClientRect();
                    return box.width > 0 && box.height > 0;
                })
                .sort((a, b) => {
                    const ra = a.getBoundingClientRect();
                    const rb = b.getBoundingClientRect();
                    return ra.top - rb.top || ra.left - rb.left;
                });

            const uniqueUrls = [];
            const seen = new Set();

            links.forEach((a) => {
                const text = (a.innerText || a.textContent || '').trim();
                const href = a.href || '';
                const onclick = a.getAttribute('onclick') || '';
                const isFillEntry =
                    text.includes('填写问卷') ||
                    text.includes('填写评价') ||
                    /填写问卷|填写评价/.test(onclick) ||
                    /viewAssess/.test(href);

                if (isFillEntry && href && !seen.has(href)) {
                    seen.add(href);
                    uniqueUrls.push(href);
                }
            });

            return uniqueUrls;
        },

        fillForm: async () => {
            const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
            const clickVisibleFive = () => {
                const radios = Array.from(document.querySelectorAll(CONFIG.SEL_RADIO_5));
                const target = radios.find((r) => {
                    const box = r.getBoundingClientRect();
                    return !r.checked && box.width > 0 && box.height > 0;
                });
                if (!target) return false;
                target.click();
                return true;
            };

            const fillTextareas = () => {
                const textareas = Array.from(document.querySelectorAll(CONFIG.SEL_TEXTAREA)).filter((ta) => {
                    const box = ta.getBoundingClientRect();
                    return box.width > 0 && box.height > 0 && !ta.disabled && !ta.readOnly;
                });

                if (textareas.length === 0) return false;

                const lastIndex = textareas.length - 1;
                textareas.forEach((ta, i) => {
                    if (ta.value) return;
                    if (i === lastIndex - 1) ta.value = CONFIG.COMMENTS[0];
                    else if (i === lastIndex) ta.value = CONFIG.COMMENTS[1];
                    else ta.value = CONFIG.COMMENTS[2];
                });

                return true;
            };

            const scrollToBottom = async () => {
                const start = window.scrollY || document.documentElement.scrollTop || 0;
                const maxScroll = Math.max(
                    document.body.scrollHeight,
                    document.documentElement.scrollHeight
                );
                window.scrollTo(0, maxScroll);
                await sleep(300);
                for (let i = 0; i < 8; i++) {
                    window.scrollTo(0, document.body.scrollHeight);
                    await sleep(150);
                    if ((window.innerHeight + window.scrollY) >= document.body.scrollHeight - 5) break;
                }
                if (start > 0) window.scrollTo(0, start);
            };

            document.querySelectorAll('.questionDiv, .answerDiv').forEach((d) => {
                d.style.display = 'block';
            });

            for (let i = 0; i < 30; i++) {
                const clicked = clickVisibleFive();
                const textFilled = fillTextareas();
                if (!clicked && !textFilled) break;
                await sleep(250);
            }

            fillTextareas();
            await scrollToBottom();
        },

        submitForm: async () => {
            const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
            const trySubmitButtons = () => {
                const candidates = Array.from(document.querySelectorAll(CONFIG.SEL_SUBMIT));
                const visible = candidates.find((el) => {
                    const box = el.getBoundingClientRect();
                    return box.width > 0 && box.height > 0 && !el.disabled;
                });
                if (visible) {
                    visible.click();
                    return true;
                }
                return false;
            };

            if (typeof window.allNum !== 'undefined') {
                const problemIds = document.querySelectorAll('input[name="problem_id"]');
                if (problemIds.length > 0 && window.allNum < problemIds.length) {
                    window.allNum = problemIds.length;
                }
            }

            let submitted = false;
            if (typeof window.goSubmitForm === 'function') {
                window.goSubmitForm();
                submitted = true;
                await sleep(800);
                if (!Utils.PageType.isError()) submitted = trySubmitButtons() || submitted;
            } else {
                if (trySubmitButtons()) {
                    submitted = true;
                } else {
                    const btn = document.querySelector('button, input, a');
                    if (btn && /提交/.test((btn.innerText || btn.value || btn.textContent || '').trim())) {
                        btn.click();
                        submitted = true;
                    }
                }
            }

            return submitted;
        },

        returnToListAfterSubmit: async () => {
            if (!Utils.State.isRunning()) return;
            if (!Utils.PageType.isError()) {
                Utils.State.setStatus('IDLE');
                window.location.href = CONFIG.LIST_URL;
            }
        },

        clickBack: () => {
            const link = document.querySelector(CONFIG.SEL_BACK_LINK);
            if (link) link.click();
            else window.history.go(-1);
        }
    };

    const Controllers = {
        onListPage: async () => {
            if (!Utils.State.isRunning()) {
                UI.init();
                UI.renderIdle('list');
                return;
            }

            UI.init();
            let queue = Utils.State.getQueue();

            if (queue.length === 0) {
                UI.renderRunning(0, '正在扫描课程...');
                queue = Actions.scanCourses();
                Utils.State.setQueue(queue);
                Utils.log(`扫描到 ${queue.length} 个可点击的评价入口`);
            }

            UI.renderRunning(queue.length, '准备打开“填写问卷”...');

            if (queue.length > 0) {
                const nextUrl = queue[0];
                Utils.State.setQueue(queue.slice(1));
                Utils.State.setStatus('IDLE');
                Utils.log('即将跳转下一门...');
                await Utils.sleep(CONFIG.DELAY_LIST_JUMP);
                window.location.href = nextUrl;
            } else {
                Utils.State.reset();
                const finishBtn = document.querySelector(
                    'input[value*="我已完成全部评价"], input[value*="查看成绩"]'
                );
                if (finishBtn) {
                    Utils.log('全部完成，跳转查看成绩');
                    finishBtn.click();
                } else {
                    alert('🎉 全部评价完成！请手动点击「查看成绩」按钮。');
                    location.reload();
                }
            }
        },

        onDetailPage: async () => {
            if (!Utils.State.isRunning()) {
                UI.init();
                UI.renderIdle('detail');
                return;
            }

            UI.init();
            const queue = Utils.State.getQueue();
            const status = Utils.State.getStatus();
            UI.renderRunning(queue.length, `填写中 [${status}]`);

            for (let i = 0; i < 20; i++) {
                if (typeof window.allNum !== 'undefined' && window.allNum > 0) break;
                await Utils.sleep(100);
            }

            if (typeof window.allNum === 'undefined' || window.allNum === 0) {
                const problemIds = document.querySelectorAll('input[name="problem_id"]');
                if (problemIds.length > 0) window.allNum = problemIds.length;
            }

            if (status === 'IDLE' || status === 'ATTEMPT_1') {
                Utils.log('第一次提交...');
                Utils.State.setStatus('ATTEMPT_1');
                await Actions.fillForm();
                Utils.log('等待 3 分钟后提交...');
                await Utils.sleep(CONFIG.DELAY_MIN_STAY_MS);
                await Utils.sleep(CONFIG.DELAY_SUBMIT_FAST);
                const submitted = await Actions.submitForm();
                if (submitted) await Actions.returnToListAfterSubmit();
            } else if (status === 'RETRY') {
                Utils.log('第二次提交...');
                await Actions.fillForm();
                Utils.log('等待 3 分钟后提交...');
                await Utils.sleep(CONFIG.DELAY_MIN_STAY_MS);
                await Utils.sleep(CONFIG.DELAY_SUBMIT_FAST);
                const submitted = await Actions.submitForm();
                if (submitted) await Actions.returnToListAfterSubmit();
            }
        },

        onErrorPage: async () => {
            if (!Utils.State.isRunning()) return;
            UI.init();
            const status = Utils.State.getStatus();
            if (status === 'ATTEMPT_1') {
                UI.renderRunning(Utils.State.getQueue().length, '⚠️ 返回重试中');
                Utils.State.setStatus('RETRY');
                await Utils.sleep(CONFIG.DELAY_BACK_CLICK);
                Actions.clickBack();
            } else {
                Utils.State.setRunning('false');
            }
        },

        onFrameworkPage: () => {
            UI.init();
            UI.renderFramework();
        }
    };

    function main() {
        try {
            if (!document.body && !document.documentElement) return;

            if (Utils.PageType.isFramework() && window.top === window.self) {
                Controllers.onFrameworkPage();
                return;
            }

            if (Utils.PageType.isError()) {
                Controllers.onErrorPage();
            } else if (Utils.PageType.isDetail() || Utils.PageType.hasFormContent()) {
                Controllers.onDetailPage();
            } else if (Utils.PageType.isList() || Utils.PageType.hasListContent()) {
                Controllers.onListPage();
            } else if (window.top === window.self) {
                UI.init();
                UI.renderFramework();
            }
        } catch (err) {
            console.error('[SWJTU-Eval] error:', err);
        }
    }

    function boot() {
        main();
        setTimeout(main, 500);
        setTimeout(main, 1500);
        setTimeout(main, 3000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
