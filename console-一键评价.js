/**
 * 备用方案：不依赖 Tampermonkey
 *
 * 用法：
 * 1. 登录教务系统
 * 2. 打开 https://jwc.swjtu.edu.cn/vatuu/AssessAction?setAction=list
 * 3. 按 F12 打开开发者工具 → Console（控制台）
 * 4. 全选复制本文件内容，粘贴到控制台，回车
 * 5. 输入 startEval() 回车，开始自动评价
 */

(function () {
    const LIST_URL = 'https://jwc.swjtu.edu.cn/vatuu/AssessAction?setAction=list';
    const KEY = 'SWJTU_CONSOLE_EVAL';

    function sleep(ms) {
        return new Promise((r) => setTimeout(r, ms));
    }

    function fillForm() {
        document.querySelectorAll('.questionDiv, .answerDiv').forEach((d) => (d.style.display = 'block'));
        document.querySelectorAll('input[type="radio"][score="5.0"]').forEach((r) => {
            if (!r.checked) r.click();
        });
        const comments = ['老师授课认真负责，知识点讲解清晰', '无'];
        document.querySelectorAll('textarea').forEach((ta, i) => {
            if (!ta.value) ta.value = comments[i] || '无';
        });
    }

    function submitForm() {
        if (typeof window.allNum !== 'undefined') {
            const n = document.querySelectorAll('input[name="problem_id"]').length;
            if (n > 0) window.allNum = n;
        }
        if (typeof window.goSubmitForm === 'function') window.goSubmitForm();
        else document.querySelector('input[value="提交"]')?.click();
    }

    function scanLinks() {
        return [...document.querySelectorAll('a')]
            .filter((a) => (a.innerText || '').includes('填写问卷'))
            .map((a) => a.href);
    }

    window.startEval = async function () {
        if (!location.href.includes('AssessAction')) {
            alert('请先打开评价列表页：\n' + LIST_URL);
            window.location.href = LIST_URL;
            return;
        }

        if (location.href.includes('viewAssess')) {
            console.log('填写当前问卷...');
            fillForm();
            await sleep(50);
            submitForm();
            console.log('已提交，等待页面跳转...');
            return;
        }

        let queue = JSON.parse(sessionStorage.getItem(KEY) || 'null');
        if (!queue) {
            queue = scanLinks();
            sessionStorage.setItem(KEY, JSON.stringify(queue));
            console.log('待评价课程:', queue.length, '门');
        }

        if (queue.length === 0) {
            sessionStorage.removeItem(KEY);
            alert('全部完成！');
            document.querySelector('input[value*="查看成绩"]')?.click();
            return;
        }

        const next = queue.shift();
        sessionStorage.setItem(KEY, JSON.stringify(queue));
        console.log('跳转:', next);
        location.href = next;
    };

    window.stopEval = function () {
        sessionStorage.removeItem(KEY);
        console.log('已停止');
    };

    console.log('%c[SWJTU] 控制台脚本已加载', 'color:green;font-size:14px');
    console.log('输入 startEval() 开始自动评价');
    console.log('输入 stopEval() 停止');
})();
