const form = document.getElementById('plannerForm');
const statusMessage = document.getElementById('statusMessage');
const generateButton = document.getElementById('generateButton');
const results = document.getElementById('results');
const savePlanButton = document.getElementById('savePlanButton');
const savedPlanList = document.getElementById('savedPlanList');
const scheduleList = document.getElementById('scheduleList');
const preparationList = document.getElementById('preparationTaskList');
const colorInput = document.getElementById('favoriteColor');
const colorSwatch = document.getElementById('colorSwatch');
const colorValue = document.getElementById('colorValue');
const lodgingFields = document.getElementById('lodgingFields');
const checkInInput = document.getElementById('checkInDate');
const checkOutInput = document.getElementById('checkOutDate');

const yen = new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 });
const savedPlansKey = 'oshiPlanner.savedPlans.v1';
let savedPlans = loadSavedPlans();
let activePlan = null;

renderSavedPlans();
updateSaveButton();

colorInput.addEventListener('input', () => {
    colorSwatch.style.backgroundColor = colorInput.value;
    colorValue.textContent = colorInput.value.toUpperCase();
    document.documentElement.style.setProperty('--oshi-accent', colorInput.value);
});
colorInput.dispatchEvent(new Event('input'));
updateLodgingFields();

form.addEventListener('submit', generatePlan);
form.querySelectorAll('input[name="stayOvernight"]').forEach((input) => input.addEventListener('change', updateLodgingFields));
checkInInput.addEventListener('change', updateLodgingFields);
checkOutInput.addEventListener('change', updateLodgingFields);
savePlanButton.addEventListener('click', saveCurrentPlan);
document.getElementById('addScheduleButton').addEventListener('click', addScheduleItem);
scheduleList.addEventListener('input', updateScheduleItem);
scheduleList.addEventListener('click', handleScheduleListClick);
document.getElementById('addPreparationTaskButton').addEventListener('click', addPreparationTask);
preparationList.addEventListener('input', updatePreparationTask);
preparationList.addEventListener('change', handlePreparationTaskChange);
preparationList.addEventListener('click', handlePreparationTaskClick);
document.getElementById('editPlanButton').addEventListener('click', () => {
    document.getElementById('form-title').scrollIntoView({ behavior: 'smooth', block: 'center' });
    document.getElementById('oshiName').focus({ preventScroll: true });
});

async function generatePlan(event) {
    event.preventDefault();
    updateLodgingFields();
    if (!form.reportValidity()) return;

    const values = new FormData(form);
    const stayOvernight = values.get('stayOvernight') === 'yes';
    const planInput = {
        oshiName: values.get('oshiName').trim(),
        eventName: values.get('eventName').trim(),
        venue: values.get('venue').trim(),
        eventDate: values.get('eventDate'),
        startTime: values.get('startTime'),
        budget: Number(values.get('budget')),
        favoriteColor: colorInput.value,
        stayOvernight,
        checkInDate: stayOvernight ? values.get('checkInDate') : '',
        checkOutDate: stayOvernight ? values.get('checkOutDate') : '',
        nightlyBudget: stayOvernight ? Number(values.get('nightlyBudget')) : 0,
        desiredArea: stayOvernight ? values.get('desiredArea').trim() : '',
    };

    if (!Number.isFinite(planInput.budget) || planInput.budget < 1 || planInput.budget > 10000000) {
        showStatus('予算は1円以上、1,000万円以下で入力してください。', true);
        return;
    }

    setLoading(true);
    showStatus(stayOvernight ? 'プランとホテル候補を調べています…' : 'きらきらのプランを考えています…', false);
    results.hidden = true;
    activePlan = null;
    updateSaveButton();

    try {
        const response = await fetch('/api/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: `${planInput.oshiName}の推し活プラン`, ...planInput }),
        });

        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'プランを作成できませんでした。');

        const plan = payload.data;
        if (!Array.isArray(plan.hotelCandidates)) plan.hotelCandidates = [];
        if (typeof plan.hotelCandidateNote !== 'string') plan.hotelCandidateNote = '';
        validatePlan(plan, true, planInput);
        activePlan = {
            id: null,
            plan,
            input: planInput,
            title: payload.title || `${planInput.oshiName}の推し活プラン`,
            preparationChecked: plan.preparationTasks.map(() => false),
        };
        renderPlan(plan, planInput, activePlan.title, [], activePlan.preparationChecked);
        updateSaveButton();
        showStatus('プランができました。すてきな一日になりますように ♡', false);
        results.hidden = false;
        results.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
        console.error('Plan generation failed:', error);
        showStatus(error.message || 'プランの作成に失敗しました。時間をおいてもう一度お試しください。', true);
    } finally {
        setLoading(false);
    }
}

function validatePlan(plan, isGeneratedPlan = false, input = null) {
    if (!plan || !Array.isArray(plan.schedule)
        || !Array.isArray(plan.checklist) || !plan.checklist.length
        || !Array.isArray(plan.preparationTasks)
        || !Array.isArray(plan.budget) || !plan.budget.length
        || !Array.isArray(plan.hotelCandidates)
        || typeof plan.hotelCandidateNote !== 'string'
        || !Array.isArray(plan.advice) || !plan.advice.length) {
        throw new Error('AIの回答を読み取れませんでした。もう一度お試しください。');
    }
    if (plan.checklist.length < 6 || plan.checklist.length > 10
        || (isGeneratedPlan && (plan.preparationTasks.length < 5 || plan.preparationTasks.length > 8))
        || plan.budget.length < 3 || plan.budget.length > 7
        || plan.advice.length < 3 || plan.advice.length > 5) {
        throw new Error('AIの回答数が指定範囲と異なります。もう一度お試しください。');
    }
    if (plan.schedule.some((item) => !item || typeof item.time !== 'string' || typeof item.title !== 'string' || typeof item.detail !== 'string')
        || plan.checklist.some((item) => !item || typeof item.item !== 'string' || typeof item.reason !== 'string')
        || plan.preparationTasks.some((item) => !item || typeof item.task !== 'string' || typeof item.timing !== 'string')
        || plan.budget.some((item) => !item || typeof item.category !== 'string' || typeof item.note !== 'string')
        || plan.hotelCandidates.length > 3
        || plan.hotelCandidates.some((item) => !item || typeof item.name !== 'string' || !item.name
            || typeof item.area !== 'string' || !item.area
            || !Number.isSafeInteger(item.nightlyPrice) || item.nightlyPrice < 1
            || typeof item.access !== 'string' || !item.access
            || typeof item.reason !== 'string' || !item.reason
            || typeof item.sourceTitle !== 'string' || !item.sourceTitle
            || typeof item.sourceUrl !== 'string' || !item.sourceUrl.startsWith('https://'))
        || plan.advice.some((item) => typeof item !== 'string')) {
        throw new Error('AIの回答を読み取れませんでした。もう一度お試しください。');
    }
    if (isGeneratedPlan && input?.stayOvernight === false && plan.hotelCandidates.length) {
        throw new Error('宿泊しないプランにホテル候補が含まれています。もう一度お試しください。');
    }
    if (plan.budget.some((item) => !Number.isSafeInteger(item.amount) || item.amount < 0)) {
        throw new Error('予算データを読み取れませんでした。もう一度お試しください。');
    }
}

function renderPlan(plan, input, title, checklistChecked = [], preparationChecked = []) {
    document.documentElement.style.setProperty('--oshi-accent', input.favoriteColor);
    colorInput.value = input.favoriteColor;
    colorSwatch.style.backgroundColor = input.favoriteColor;
    colorValue.textContent = input.favoriteColor.toUpperCase();
    document.getElementById('resultsSubtitle').textContent = `${formatDate(input.eventDate)} · ${input.eventName} · ${input.venue}`;
    const heading = document.getElementById('resultsTitle');
    const headingHeart = document.createElement('span');
    headingHeart.setAttribute('aria-hidden', 'true');
    headingHeart.textContent = ' ♡';
    heading.replaceChildren(document.createTextNode(title || '今日の推し活プラン'), headingHeart);
    renderSchedule(plan.schedule);
    renderChecklist(plan.checklist, checklistChecked);
    renderPreparationTasks(plan.preparationTasks || [], preparationChecked);
    renderHotelCandidates(plan.hotelCandidates || [], plan.hotelCandidateNote || '', input);
    renderBudget(plan.budget, input.budget);
    renderAdvice(plan.advice);
}

function renderHotelCandidates(candidates, note, input) {
    const card = document.getElementById('hotelCard');
    const list = document.getElementById('hotelList');
    card.hidden = input.stayOvernight !== true;
    list.replaceChildren();
    if (card.hidden) return;

    document.getElementById('hotelFootnote').hidden = candidates.length === 0;
    const staySummary = document.getElementById('hotelStaySummary');
    staySummary.textContent = `${formatDate(input.checkInDate)}〜${formatDate(input.checkOutDate)} · ${input.desiredArea} · 1泊 ${yen.format(input.nightlyBudget)}まで`;
    document.getElementById('hotelCandidateNote').textContent = note;
    const nights = countNights(input.checkInDate, input.checkOutDate);
    candidates.forEach((hotel) => {
        const entry = document.createElement('li');
        const name = document.createElement('h4');
        const details = document.createElement('dl');
        const area = document.createElement('div');
        const price = document.createElement('div');
        const access = document.createElement('div');
        const reason = document.createElement('p');
        const source = document.createElement('a');

        entry.className = 'hotel-entry';
        name.className = 'hotel-name';
        name.textContent = hotel.name;
        details.className = 'hotel-details';
        addHotelDetail(area, 'エリア', hotel.area);
        const stayTotal = nights > 0 ? ` · 約${yen.format(hotel.nightlyPrice * nights)} / ${nights}泊` : '';
        addHotelDetail(price, '料金目安', `約${yen.format(hotel.nightlyPrice)} / 泊${stayTotal}`);
        addHotelDetail(access, '会場へのアクセス', hotel.access);
        reason.className = 'hotel-reason';
        reason.textContent = hotel.reason;
        source.className = 'hotel-source';
        source.href = hotel.sourceUrl;
        source.target = '_blank';
        source.rel = 'noopener noreferrer';
        source.textContent = `情報ソース：${hotel.sourceTitle}`;
        details.append(area, price, access);
        entry.append(name, details, reason, source);
        list.append(entry);
    });
}

function addHotelDetail(container, label, value) {
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    container.append(term, description);
}

function renderSchedule(items) {
    scheduleList.replaceChildren();
    if (!items.length) {
        const empty = document.createElement('li');
        empty.className = 'schedule-empty';
        empty.textContent = '予定はありません。「予定を追加」から登録できます。';
        scheduleList.append(empty);
        return;
    }

    items.forEach((item, index) => {
        const entry = document.createElement('li');
        const fields = document.createElement('div');
        const timeField = createScheduleField('時刻', 'time', item.time, '例：開演30分前');
        const titleField = createScheduleField('予定', 'title', item.title, '例：会場に到着');
        const detailField = createScheduleField('内容', 'detail', item.detail, '内容や確認事項');
        const deleteButton = document.createElement('button');

        entry.dataset.scheduleIndex = String(index);
        fields.className = 'schedule-fields';
        detailField.classList.add('schedule-detail-field');
        deleteButton.className = 'delete-schedule-button';
        deleteButton.type = 'button';
        deleteButton.dataset.scheduleAction = 'delete';
        deleteButton.textContent = '削除';
        deleteButton.setAttribute('aria-label', `予定 ${index + 1} を削除`);

        fields.append(timeField, titleField, detailField);
        entry.append(fields, deleteButton);
        scheduleList.append(entry);
    });
}

function createScheduleField(labelText, fieldName, value, placeholder) {
    const label = document.createElement('label');
    const caption = document.createElement('span');
    const input = fieldName === 'detail' ? document.createElement('textarea') : document.createElement('input');

    label.className = 'schedule-field';
    caption.textContent = labelText;
    input.className = fieldName === 'detail' ? 'schedule-textarea' : 'schedule-input';
    input.dataset.scheduleField = fieldName;
    input.value = value || '';
    input.placeholder = placeholder;
    if (fieldName === 'detail') input.rows = 2;
    label.append(caption, input);
    return label;
}

function addScheduleItem() {
    if (!activePlan) return;
    activePlan.plan.schedule.push({ time: '', title: '', detail: '' });
    renderSchedule(activePlan.plan.schedule);
    markPlanDirty();
    const newTimeInput = scheduleList.lastElementChild?.querySelector('[data-schedule-field="time"]');
    newTimeInput?.focus();
}

function updateScheduleItem(event) {
    const field = event.target.dataset.scheduleField;
    const entry = event.target.closest('[data-schedule-index]');
    if (!activePlan || !field || !entry) return;

    const index = Number(entry.dataset.scheduleIndex);
    const scheduleItem = activePlan.plan.schedule[index];
    if (!scheduleItem) return;
    scheduleItem[field] = event.target.value;
    markPlanDirty();
}

function handleScheduleListClick(event) {
    const button = event.target.closest('[data-schedule-action="delete"]');
    const entry = button?.closest('[data-schedule-index]');
    if (!activePlan || !entry) return;

    const deletedIndex = Number(entry.dataset.scheduleIndex);
    activePlan.plan.schedule.splice(deletedIndex, 1);
    renderSchedule(activePlan.plan.schedule);
    markPlanDirty();
    const nextEntry = scheduleList.children[Math.min(deletedIndex, scheduleList.children.length - 1)];
    const nextField = nextEntry?.querySelector('[data-schedule-field="time"]');
    (nextField || document.getElementById('addScheduleButton')).focus();
}

function markPlanDirty() {
    if (activePlan) activePlan.isDirty = true;
    updateSaveButton();
}

function renderChecklist(items, checkedItems = []) {
    const list = document.getElementById('checklist');
    list.replaceChildren();
    items.forEach((item, index) => {
        const entry = document.createElement('li');
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        const text = document.createElement('span');
        const name = document.createElement('strong');
        const reason = document.createElement('small');
        checkbox.type = 'checkbox';
        checkbox.id = `check-item-${index}`;
        checkbox.checked = checkedItems[index] === true;
        name.textContent = item.item || '持ち物';
        reason.textContent = item.reason || '';
        text.append(name, reason);
        label.htmlFor = checkbox.id;
        label.append(checkbox, text);
        entry.append(label);
        list.append(entry);
        checkbox.addEventListener('change', handleChecklistChange);
    });
    updateChecklistProgress();
}

function handleChecklistChange() {
    updateChecklistProgress();
    if (!activePlan || !activePlan.id) return;

    const savedPlan = savedPlans.find((item) => item.id === activePlan.id);
    if (!savedPlan) return;
    savedPlan.checklistChecked = getChecklistChecked();
    try {
        persistSavedPlans();
    } catch (error) {
        console.error('Could not update saved checklist:', error);
        showStatus('チェック状況を保存できませんでした。ブラウザーの保存領域を確認してください。', true);
    }
}

function updateChecklistProgress() {
    const boxes = [...document.querySelectorAll('#checklist input[type="checkbox"]')];
    const checked = boxes.filter((box) => box.checked).length;
    document.getElementById('checkProgress').textContent = `${checked}個 / ${boxes.length}個`;
    document.getElementById('progressFill').style.width = boxes.length ? `${checked / boxes.length * 100}%` : '0%';
}

function renderPreparationTasks(items, checkedItems = []) {
    preparationList.replaceChildren();
    if (!items.length) {
        const empty = document.createElement('li');
        empty.className = 'preparation-empty';
        empty.textContent = 'やることはありません。「項目を追加」から登録できます。';
        preparationList.append(empty);
        updatePreparationProgress();
        return;
    }

    items.forEach((item, index) => {
        const entry = document.createElement('li');
        const checkbox = document.createElement('input');
        const fields = document.createElement('div');
        const taskField = createPreparationField('やること', 'task', item.task, '例：チケットの発券方法を確認');
        const timingField = createPreparationField('いつまで・いつ', 'timing', item.timing, '例：発券開始後');
        const deleteButton = document.createElement('button');

        entry.dataset.preparationIndex = String(index);
        entry.className = 'preparation-task-entry';
        checkbox.type = 'checkbox';
        checkbox.className = 'preparation-task-checkbox';
        checkbox.dataset.preparationCheck = 'true';
        checkbox.id = `preparation-check-${index}`;
        checkbox.checked = checkedItems[index] === true;
        checkbox.setAttribute('aria-label', `${item.task || '準備項目'}を完了`);
        if (checkbox.checked) entry.classList.add('is-complete');

        fields.className = 'preparation-task-fields';
        deleteButton.className = 'delete-preparation-button';
        deleteButton.type = 'button';
        deleteButton.dataset.preparationAction = 'delete';
        deleteButton.textContent = '削除';
        deleteButton.setAttribute('aria-label', `準備項目 ${index + 1} を削除`);

        fields.append(taskField, timingField);
        entry.append(checkbox, fields, deleteButton);
        preparationList.append(entry);
    });
    updatePreparationProgress();
}

function createPreparationField(labelText, fieldName, value, placeholder) {
    const label = document.createElement('label');
    const caption = document.createElement('span');
    const input = document.createElement('input');
    label.className = 'preparation-field';
    caption.textContent = labelText;
    input.className = 'preparation-input';
    input.dataset.preparationField = fieldName;
    input.value = value || '';
    input.placeholder = placeholder;
    label.append(caption, input);
    return label;
}

function addPreparationTask() {
    if (!activePlan) return;
    activePlan.plan.preparationTasks.push({ task: '', timing: '' });
    activePlan.preparationChecked.push(false);
    renderPreparationTasks(activePlan.plan.preparationTasks, activePlan.preparationChecked);
    markPlanDirty();
    preparationList.lastElementChild?.querySelector('[data-preparation-field="task"]')?.focus();
}

function updatePreparationTask(event) {
    const field = event.target.dataset.preparationField;
    const entry = event.target.closest('[data-preparation-index]');
    if (!activePlan || !field || !entry) return;

    const index = Number(entry.dataset.preparationIndex);
    const item = activePlan.plan.preparationTasks[index];
    if (!item) return;
    item[field] = event.target.value;
    if (field === 'task') {
        entry.querySelector('[data-preparation-check]')?.setAttribute('aria-label', `${item.task || '準備項目'}を完了`);
    }
    markPlanDirty();
}

function handlePreparationTaskChange(event) {
    const checkbox = event.target.closest('[data-preparation-check]');
    const entry = checkbox?.closest('[data-preparation-index]');
    if (!activePlan || !checkbox || !entry) return;

    entry.classList.toggle('is-complete', checkbox.checked);
    activePlan.preparationChecked = getPreparationChecked();
    updatePreparationProgress();
    if (!activePlan.id || activePlan.isDirty) return;

    const savedPlan = savedPlans.find((item) => item.id === activePlan.id);
    if (!savedPlan) return;
    const previousChecked = savedPlan.preparationChecked;
    savedPlan.preparationChecked = [...activePlan.preparationChecked];
    try {
        persistSavedPlans();
    } catch (error) {
        savedPlan.preparationChecked = previousChecked;
        activePlan.preparationChecked = [...previousChecked];
        console.error('Could not update saved preparation tasks:', error);
        renderPreparationTasks(activePlan.plan.preparationTasks, activePlan.preparationChecked);
        showStatus('やることのチェック状況を保存できませんでした。ブラウザーの保存領域を確認してください。', true);
    }
}

function handlePreparationTaskClick(event) {
    const button = event.target.closest('[data-preparation-action="delete"]');
    const entry = button?.closest('[data-preparation-index]');
    if (!activePlan || !entry) return;

    const deletedIndex = Number(entry.dataset.preparationIndex);
    activePlan.plan.preparationTasks.splice(deletedIndex, 1);
    activePlan.preparationChecked.splice(deletedIndex, 1);
    renderPreparationTasks(activePlan.plan.preparationTasks, activePlan.preparationChecked);
    markPlanDirty();
    const nextEntry = preparationList.children[Math.min(deletedIndex, preparationList.children.length - 1)];
    const nextField = nextEntry?.querySelector('[data-preparation-field="task"]');
    (nextField || document.getElementById('addPreparationTaskButton')).focus();
}

function updatePreparationProgress() {
    const boxes = [...preparationList.querySelectorAll('[data-preparation-check]')];
    const checked = boxes.filter((box) => box.checked).length;
    const percent = boxes.length ? Math.round(checked / boxes.length * 100) : 0;
    document.getElementById('preparationProgressText').textContent = `${percent}% 完了 · ${checked}/${boxes.length}件`;
    document.getElementById('preparationProgressFill').style.width = boxes.length ? `${checked / boxes.length * 100}%` : '0%';
    document.getElementById('preparationProgressTrack').setAttribute('aria-valuenow', String(percent));
}

function getPreparationChecked() {
    return [...preparationList.querySelectorAll('[data-preparation-check]')].map((checkbox) => checkbox.checked);
}

function renderBudget(items, totalBudget) {
    const list = document.getElementById('budgetList');
    list.replaceChildren();
    const estimatedTotal = items.reduce((sum, item) => sum + item.amount, 0);
    const remaining = totalBudget - estimatedTotal;
    const warning = document.getElementById('budgetWarning');
    const remainingRow = document.querySelector('.budget-remaining');

    document.getElementById('budgetLimit').textContent = yen.format(totalBudget);
    document.getElementById('budgetTotal').textContent = yen.format(estimatedTotal);
    document.getElementById('budgetRemaining').textContent = yen.format(remaining);
    remainingRow.classList.toggle('is-over', remaining < 0);
    warning.hidden = remaining >= 0;
    warning.textContent = remaining < 0
        ? `内訳の合計が入力予算を${yen.format(Math.abs(remaining))}超えています。金額や項目を調整してください。`
        : '';

    const colors = ['#b8a0e8', '#d6c8f2', '#9b85cf', '#eadff9', '#c8b7e9', '#a997d7'];
    items.forEach((item, index) => {
        const amount = item.amount;
        const entry = document.createElement('li');
        const top = document.createElement('div');
        const category = document.createElement('strong');
        const value = document.createElement('span');
        const track = document.createElement('span');
        const fill = document.createElement('span');
        const note = document.createElement('small');
        const percent = totalBudget > 0 ? Math.max(0, Math.min(100, amount / totalBudget * 100)) : 0;
        category.textContent = item.category || 'その他';
        value.textContent = yen.format(amount);
        fill.style.width = `${percent}%`;
        fill.style.backgroundColor = colors[index % colors.length];
        note.textContent = item.note || '';
        top.append(category, value);
        track.className = 'budget-track';
        fill.className = 'budget-fill';
        track.append(fill);
        entry.append(top, track, note);
        list.append(entry);
    });
}

function renderAdvice(items) {
    const list = document.getElementById('adviceList');
    list.replaceChildren();
    items.forEach((item) => {
        const entry = document.createElement('li');
        const mark = document.createElement('span');
        const text = document.createElement('p');
        mark.textContent = '✧';
        text.textContent = item;
        entry.append(mark, text);
        list.append(entry);
    });
}

function formatDate(value) {
    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(date);
}

function loadSavedPlans() {
    try {
        const stored = localStorage.getItem(savedPlansKey);
        if (!stored) return [];
        const parsed = JSON.parse(stored);
        if (!Array.isArray(parsed)) return [];
        const seenIds = new Set();
        return parsed.map(normalizeSavedPlan).filter((plan) => {
            if (!plan || seenIds.has(plan.id)) return false;
            seenIds.add(plan.id);
            return true;
        });
    } catch (error) {
        console.error('Could not read saved plans:', error);
        return [];
    }
}

function normalizeSavedPlan(record) {
    if (!record || typeof record !== 'object' || typeof record.id !== 'string' || !record.id
        || !record.input || typeof record.input !== 'object' || !record.plan || typeof record.plan !== 'object') return null;

    const input = {
        ...record.input,
        stayOvernight: record.input.stayOvernight === true,
        checkInDate: typeof record.input.checkInDate === 'string' ? record.input.checkInDate : '',
        checkOutDate: typeof record.input.checkOutDate === 'string' ? record.input.checkOutDate : '',
        nightlyBudget: Number.isSafeInteger(record.input.nightlyBudget) ? record.input.nightlyBudget : 0,
        desiredArea: typeof record.input.desiredArea === 'string' ? record.input.desiredArea : '',
    };
    if (typeof input.oshiName !== 'string' || !input.oshiName
        || typeof input.eventName !== 'string' || !input.eventName
        || typeof input.venue !== 'string' || !input.venue
        || typeof input.eventDate !== 'string' || typeof input.startTime !== 'string'
        || !Number.isFinite(input.budget) || input.budget < 1 || input.budget > 10000000
        || typeof input.favoriteColor !== 'string' || !/^#[\da-f]{6}$/i.test(input.favoriteColor)) return null;

    const plan = {
        ...record.plan,
        // 以前の保存データには準備タスクがないため、空の配列として扱う
        preparationTasks: record.plan.preparationTasks === undefined ? [] : record.plan.preparationTasks,
        // 以前の保存データには宿泊候補がないため、空の配列として扱う
        hotelCandidates: Array.isArray(record.plan.hotelCandidates) ? record.plan.hotelCandidates : [],
        hotelCandidateNote: typeof record.plan.hotelCandidateNote === 'string' ? record.plan.hotelCandidateNote : '',
    };

    try {
        validatePlan(plan);
    } catch {
        return null;
    }

    return {
        id: record.id,
        title: typeof record.title === 'string' && record.title ? record.title : `${input.oshiName}の推し活プラン`,
        input: { ...input },
        plan,
        checklistChecked: record.plan.checklist.map((_, index) => Array.isArray(record.checklistChecked) && record.checklistChecked[index] === true),
        preparationChecked: plan.preparationTasks.map((_, index) => Array.isArray(record.preparationChecked) && record.preparationChecked[index] === true),
        savedAt: typeof record.savedAt === 'string' ? record.savedAt : '',
    };
}

function persistSavedPlans() {
    localStorage.setItem(savedPlansKey, JSON.stringify(savedPlans));
}

function renderSavedPlans() {
    savedPlanList.replaceChildren();
    document.getElementById('savedPlanCount').textContent = `${savedPlans.length}件`;

    if (!savedPlans.length) {
        const empty = document.createElement('li');
        empty.className = 'saved-plan-empty';
        empty.textContent = 'まだ保存したプランはありません。AIのプランを作成して保存してね。';
        savedPlanList.append(empty);
        return;
    }

    savedPlans.forEach((plan) => {
        const entry = document.createElement('li');
        const selectButton = document.createElement('button');
        const title = document.createElement('strong');
        const details = document.createElement('span');
        const deleteButton = document.createElement('button');
        entry.className = 'saved-plan-item';
        selectButton.className = 'saved-plan-select';
        selectButton.type = 'button';
        title.textContent = `${plan.input.oshiName} · ${plan.input.eventName}`;
        details.textContent = `${formatDate(plan.input.eventDate)} · ${plan.input.venue} · 予算 ${yen.format(plan.input.budget)}`;
        selectButton.append(title, details);
        selectButton.addEventListener('click', () => openSavedPlan(plan.id));
        deleteButton.className = 'delete-plan-button';
        deleteButton.type = 'button';
        deleteButton.textContent = '削除';
        deleteButton.setAttribute('aria-label', `${plan.input.oshiName}「${plan.input.eventName}」を削除`);
        deleteButton.addEventListener('click', () => deleteSavedPlan(plan.id));
        entry.append(selectButton, deleteButton);
        savedPlanList.append(entry);
    });
}

function openSavedPlan(id) {
    const savedPlan = savedPlans.find((plan) => plan.id === id);
    if (!savedPlan) return;

    activePlan = {
        id: savedPlan.id,
        plan: JSON.parse(JSON.stringify(savedPlan.plan)),
        input: savedPlan.input,
        title: savedPlan.title,
        isDirty: false,
        preparationChecked: [...savedPlan.preparationChecked],
    };
    document.getElementById('oshiName').value = savedPlan.input.oshiName;
    document.getElementById('eventName').value = savedPlan.input.eventName;
    document.getElementById('venue').value = savedPlan.input.venue;
    document.getElementById('eventDate').value = savedPlan.input.eventDate;
    document.getElementById('startTime').value = savedPlan.input.startTime;
    document.getElementById('budget').value = savedPlan.input.budget;
    form.querySelector(`input[name="stayOvernight"][value="${savedPlan.input.stayOvernight ? 'yes' : 'no'}"]`).checked = true;
    checkInInput.value = savedPlan.input.checkInDate;
    checkOutInput.value = savedPlan.input.checkOutDate;
    document.getElementById('nightlyBudget').value = savedPlan.input.nightlyBudget || '';
    document.getElementById('desiredArea').value = savedPlan.input.desiredArea;
    updateLodgingFields();
    colorInput.value = savedPlan.input.favoriteColor;
    colorInput.dispatchEvent(new Event('input'));
    renderPlan(activePlan.plan, savedPlan.input, savedPlan.title, savedPlan.checklistChecked, activePlan.preparationChecked);
    results.hidden = false;
    updateSaveButton();
    showStatus('保存したプランを表示しています。', false);
    results.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function saveCurrentPlan() {
    if (!activePlan) return;

    if (activePlan.id) {
        const savedPlan = savedPlans.find((item) => item.id === activePlan.id);
        if (!savedPlan || !activePlan.isDirty) return;

        const previousPlan = savedPlan.plan;
        const previousPreparationChecked = savedPlan.preparationChecked;
        const previousSavedAt = savedPlan.savedAt;
        savedPlan.plan = JSON.parse(JSON.stringify(activePlan.plan));
        savedPlan.preparationChecked = getPreparationChecked();
        savedPlan.savedAt = new Date().toISOString();
        try {
            persistSavedPlans();
        } catch (error) {
            savedPlan.plan = previousPlan;
            savedPlan.preparationChecked = previousPreparationChecked;
            savedPlan.savedAt = previousSavedAt;
            console.error('Could not update saved plan:', error);
            showStatus('変更を保存できませんでした。ブラウザーの保存領域を確認してください。', true);
            return;
        }

        activePlan.preparationChecked = [...savedPlan.preparationChecked];
        activePlan.isDirty = false;
        updateSaveButton();
        showStatus('プランの変更を保存しました。', false);
        return;
    }

    const savedPlan = {
        id: createPlanId(),
        title: activePlan.title,
        input: { ...activePlan.input },
        plan: JSON.parse(JSON.stringify(activePlan.plan)),
        checklistChecked: getChecklistChecked(),
        preparationChecked: getPreparationChecked(),
        savedAt: new Date().toISOString(),
    };
    savedPlans.unshift(savedPlan);
    try {
        persistSavedPlans();
    } catch (error) {
        savedPlans.shift();
        console.error('Could not save plan:', error);
        showStatus('プランを保存できませんでした。ブラウザーの保存領域を確認してください。', true);
        return;
    }

    activePlan.id = savedPlan.id;
    activePlan.preparationChecked = [...savedPlan.preparationChecked];
    activePlan.isDirty = false;
    renderSavedPlans();
    updateSaveButton();
    showStatus('プランを保存しました。持ち物とやることのチェック状況も記録されます。', false);
}

function deleteSavedPlan(id) {
    const index = savedPlans.findIndex((plan) => plan.id === id);
    if (index < 0) return;
    const plan = savedPlans[index];
    const planLabel = `${plan.input.oshiName}「${plan.input.eventName}」`;
    if (!window.confirm(`保存したプラン ${planLabel} を削除しますか？\n削除したプランは元に戻せません。`)) return;

    savedPlans.splice(index, 1);
    try {
        persistSavedPlans();
    } catch (error) {
        savedPlans.splice(index, 0, plan);
        console.error('Could not delete saved plan:', error);
        showStatus('プランを削除できませんでした。ブラウザーの保存領域を確認してください。', true);
        return;
    }

    if (activePlan && activePlan.id === id) {
        activePlan.id = null;
        updateSaveButton();
    }
    renderSavedPlans();
    showStatus('保存したプランを削除しました。', false);
}

function getChecklistChecked() {
    return [...document.querySelectorAll('#checklist input[type="checkbox"]')].map((checkbox) => checkbox.checked);
}

function updateLodgingFields() {
    const stay = form.querySelector('input[name="stayOvernight"]:checked')?.value === 'yes';
    lodgingFields.hidden = !stay;
    lodgingFields.querySelectorAll('input').forEach((input) => {
        input.required = stay;
    });
    checkOutInput.min = checkInInput.value || '';
    const invalidRange = stay && checkInInput.value && checkOutInput.value
        && countNights(checkInInput.value, checkOutInput.value) < 1;
    checkOutInput.setCustomValidity(invalidRange ? 'チェックアウト日はチェックイン日の翌日以降にしてください。' : '');
}

function countNights(checkInDate, checkOutDate) {
    const parseDay = (value) => {
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
        const timestamp = Date.parse(`${value}T00:00:00Z`);
        return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? timestamp : NaN;
    };
    const checkIn = parseDay(checkInDate);
    const checkOut = parseDay(checkOutDate);
    if (!Number.isFinite(checkIn) || !Number.isFinite(checkOut) || checkOut <= checkIn) return 0;
    return (checkOut - checkIn) / 86400000;
}

function updateSaveButton() {
    const isSaved = Boolean(activePlan && activePlan.id);
    const hasUnsavedChanges = Boolean(activePlan && activePlan.isDirty);
    savePlanButton.disabled = !activePlan || (isSaved && !hasUnsavedChanges);
    savePlanButton.textContent = isSaved
        ? (hasUnsavedChanges ? '変更を保存' : '保存済み ✓')
        : 'プランを保存 ♡';
}

function createPlanId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function showStatus(message, isError) {
    statusMessage.textContent = message;
    statusMessage.classList.toggle('error', isError);
}

function setLoading(isLoading) {
    generateButton.disabled = isLoading;
    generateButton.setAttribute('aria-busy', String(isLoading));
    const lodgingSelected = form.querySelector('input[name="stayOvernight"]:checked')?.value === 'yes';
    generateButton.querySelector('span:first-child').textContent = isLoading
        ? (lodgingSelected ? '候補も検索中…' : 'プランを考え中…')
        : 'わたしのプランを作る';
}
