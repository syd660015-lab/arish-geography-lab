(() => {
  'use strict';

  const panels = [...document.querySelectorAll('[data-panel]')];
  const navButtons = [...document.querySelectorAll('.nav-link[data-tab]')];
  const menuToggle = document.getElementById('menu-toggle');
  const primaryNav = document.getElementById('primary-nav');
  let activePanel = 'home';

  function activateTab(name) {
    if (!panels.some(panel => panel.dataset.panel === name)) return;
    activePanel = name;
    panels.forEach(panel => { panel.hidden = panel.dataset.panel !== name; });
    navButtons.forEach(button => {
      const active = button.dataset.tab === name;
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    primaryNav.classList.remove('is-open');
    menuToggle.setAttribute('aria-expanded', 'false');
    if (name === 'map-sim') {
      requestAnimationFrame(() => {
        initializeMap();
        if (mapInstance) mapInstance.invalidateSize();
        drawTerrain();
      });
    }
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  document.addEventListener('click', event => {
    const tabTrigger = event.target.closest('[data-tab]');
    if (tabTrigger) activateTab(tabTrigger.dataset.tab);
    const goTrigger = event.target.closest('[data-go]');
    if (goTrigger) activateTab(goTrigger.dataset.go);
  });

  menuToggle.addEventListener('click', () => {
    const opened = primaryNav.classList.toggle('is-open');
    menuToggle.setAttribute('aria-expanded', String(opened));
    menuToggle.setAttribute('aria-label', opened ? 'إغلاق قائمة الأقسام' : 'فتح قائمة الأقسام');
  });
  document.getElementById('current-year').textContent = new Date().getFullYear();

  // Map: the base layer is OpenStreetMap; the marked point is an orientation aid.
  const mapFallback = document.getElementById('map-fallback');
  let mapInstance = null;
  function initializeMap() {
    if (mapInstance || !window.L) return;
    const mapNode = document.getElementById('arish-map');
    mapInstance = L.map(mapNode, { scrollWheelZoom: false, zoomControl: true }).setView([31.1321, 33.8039], 10);
    const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
    }).addTo(mapInstance);
    L.marker([31.1321, 33.8039]).addTo(mapInstance)
      .bindPopup('<strong>العريش</strong><br>موضع إرشادي على ساحل شمال سيناء');
    tiles.once('tileload', () => mapFallback.classList.add('map-loaded'));
    tiles.once('tileerror', () => {
      if (!mapFallback.classList.contains('map-loaded')) {
        showToast('تعذر تحميل بعض طبقات الخريطة؛ يظهر الرسم الإرشادي بدلاً منها.');
      }
    });
  }

  // A deliberately schematic terrain surface; it is not measured elevation data.
  const canvas = document.getElementById('terrain-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const cols = 66;
  const rows = 36;
  let elevations = [];
  let rain = 32;
  let brush = 'raise';
  let drawing = false;
  let hasDrawn = false;

  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
  function baseElevation(x, y) {
    const yn = y / (rows - 1);
    const xn = x / (cols - 1);
    const center = 0.49 + 0.12 * Math.sin(yn * 3.8) + 0.035 * Math.sin(yn * 9.2);
    const distance = Math.abs(xn - center);
    const ripple = Math.sin(x * 0.68 + y * 0.43) * 2.2 + Math.cos(x * 0.27 - y * 0.57) * 1.6;
    return clamp(10 + yn * 53 + distance * 114 + ripple, 2, 100);
  }
  function resetElevations() {
    elevations = Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => baseElevation(x, y)));
    hasDrawn = false;
    document.getElementById('sim-status').textContent = 'تمت إعادة ضبط النموذج الافتراضي';
    drawTerrain();
  }
  function terrainColor(height, wet) {
    if (wet) return height < 24 ? '#328db0' : '#4da1b5';
    if (height < 17) return '#73875f';
    if (height < 34) return '#aaa96f';
    if (height < 53) return '#c8aa73';
    if (height < 72) return '#b2865f';
    return '#8d7058';
  }
  function drawTerrain() {
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (!elevations.length) {
      elevations = Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => baseElevation(x, y)));
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(rect.width * dpr);
    const height = Math.round(rect.height * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cw = rect.width / cols;
    const ch = rect.height / rows;
    ctx.clearRect(0, 0, rect.width, rect.height);
    const floodThreshold = 12 + rain * 0.58;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const elevation = elevations[y][x];
        const center = 0.49 + 0.12 * Math.sin((y / (rows - 1)) * 3.8) + 0.035 * Math.sin((y / (rows - 1)) * 9.2);
        const valleyDistance = Math.abs(x / (cols - 1) - center);
        const wet = rain > 3 && elevation <= floodThreshold && valleyDistance < 0.035 + rain * 0.00048;
        ctx.fillStyle = terrainColor(elevation, wet);
        ctx.fillRect(x * cw, y * ch, cw + 0.5, ch + 0.5);
        if (wet) {
          ctx.fillStyle = 'rgba(207,239,239,.20)';
          ctx.fillRect(x * cw, y * ch, cw, Math.max(1, ch * 0.24));
        }
      }
    }
    // Soft contour cues follow cell-height bands, keeping the sketch legible on small screens.
    for (let level = 22; level < 86; level += 13) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(255,248,218,.42)';
      ctx.lineWidth = 0.8;
      for (let y = 0; y < rows - 1; y++) {
        for (let x = 0; x < cols - 1; x++) {
          const here = elevations[y][x];
          const right = elevations[y][x + 1];
          if ((here < level && right >= level) || (here >= level && right < level)) {
            const edgeX = (x + 1) * cw;
            ctx.moveTo(edgeX, y * ch);
            ctx.lineTo(edgeX, (y + 1) * ch);
          }
        }
      }
      ctx.stroke();
    }
    const gradient = ctx.createLinearGradient(0, 0, 0, rect.height);
    gradient.addColorStop(0, 'rgba(59,135,161,.05)');
    gradient.addColorStop(1, 'rgba(30,65,49,.13)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, rect.width, rect.height);
  }
  function updateRain(value) {
    rain = Number(value);
    document.getElementById('rain-value').textContent = `${rain}%`;
    document.getElementById('rain-slider').setAttribute('aria-valuetext', `${rain}%`);
    document.getElementById('sim-status').textContent = rain === 0 ? 'لا يظهر جريان في هذا المشهد' : rain < 35 ? 'جريان محدود على المسارات المنخفضة' : rain < 70 ? 'تزداد المياه على امتداد المجرى' : 'انتشار أوسع للمياه في النموذج';
    drawTerrain();
  }
  document.getElementById('rain-slider').addEventListener('input', event => updateRain(event.target.value));
  document.querySelectorAll('[data-brush]').forEach(button => button.addEventListener('click', () => {
    brush = button.dataset.brush;
    document.querySelectorAll('[data-brush]').forEach(item => {
      const selected = item === button;
      item.classList.toggle('is-selected', selected);
      item.setAttribute('aria-pressed', String(selected));
    });
    document.getElementById('sim-status').textContent = brush === 'raise' ? 'أداة رفع السطح جاهزة' : 'أداة خفض السطح جاهزة';
  }));
  function paintTerrain(event) {
    if (!drawing) return;
    const bounds = canvas.getBoundingClientRect();
    const gx = clamp(Math.floor(((event.clientX - bounds.left) / bounds.width) * cols), 0, cols - 1);
    const gy = clamp(Math.floor(((event.clientY - bounds.top) / bounds.height) * rows), 0, rows - 1);
    const delta = brush === 'raise' ? 9 : -9;
    const radius = 4;
    for (let y = Math.max(0, gy - radius); y <= Math.min(rows - 1, gy + radius); y++) {
      for (let x = Math.max(0, gx - radius); x <= Math.min(cols - 1, gx + radius); x++) {
        const distance = Math.hypot(x - gx, y - gy);
        if (distance <= radius) elevations[y][x] = clamp(elevations[y][x] + delta * (1 - distance / (radius + 1)), 0, 100);
      }
    }
    hasDrawn = true;
    document.getElementById('sim-status').textContent = brush === 'raise' ? 'تم تشكيل مرتفع افتراضي؛ لاحظ تغيّر مسار المياه' : 'تم خفض السطح افتراضياً؛ لاحظ تغيّر مسار المياه';
    drawTerrain();
  }
  canvas.addEventListener('pointerdown', event => {
    drawing = true;
    canvas.setPointerCapture(event.pointerId);
    paintTerrain(event);
  });
  canvas.addEventListener('pointermove', paintTerrain);
  canvas.addEventListener('pointerup', event => {
    drawing = false;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointercancel', () => { drawing = false; });
  document.getElementById('reset-terrain').addEventListener('click', resetElevations);
  if ('ResizeObserver' in window) new ResizeObserver(drawTerrain).observe(canvas);
  window.addEventListener('resize', drawTerrain, { passive: true });

  // Gallery: short model notes open in a native, keyboard-accessible dialog.
  const modelDetails = {
    coast: { title: 'من اليابسة إلى البحر', description: 'مقطع تصوري يوضح انتقالاً افتراضياً بين اليابسة والساحل. في دراسة فعلية، تُستخدم بيانات ارتفاع موثقة لتحديد شكل الشاطئ ومناطقه.', question: 'ما البيانات التي تحتاجها لوصف تغيّر ارتفاع الأرض قرب الساحل؟' },
    wadi: { title: 'مسار وادي العريش', description: 'تصوّر مبسط لفكرة المجرى الموسمي: تتجمع المياه من أحواض أعلى، ثم تتجه مع الانحدار نحو المخرج الساحلي. اتجاه الخط في هذا الرسم توضيحي لا مسح دقيق.', question: 'كيف يمكن أن يغيّر انحدار السطح سرعة جريان الماء؟' },
    contour: { title: 'لغة خطوط الكنتور', description: 'الخطوط المتساوية الارتفاع طريقة لتمثيل سطح ثلاثي الأبعاد على خريطة مسطحة. تقارب الخطوط يشير عادة إلى انحدار أشد، وتباعدها إلى انحدار ألطف.', question: 'ماذا تتوقع أن تعني خطوط كنتور متقاربة جداً؟' },
    gis: { title: 'طبقات المكان', description: 'تتيح نظم المعلومات الجغرافية تنظيم معالم مختلفة في طبقات ومقارنتها مكانياً؛ مثل الطرق والمجاري والارتفاعات وحدود التجمعات.', question: 'ما الطبقة التي ستضيفها أولاً لدراسة منطقة معرضة لتجمع المياه؟' }
  };
  const dialog = document.getElementById('model-dialog');
  document.getElementById('gallery-grid').addEventListener('click', event => {
    const button = event.target.closest('[data-model]');
    if (!button) return;
    const model = modelDetails[button.dataset.model];
    if (!model) return;
    document.getElementById('dialog-title').textContent = model.title;
    document.getElementById('dialog-description').textContent = model.description;
    document.getElementById('dialog-question').textContent = model.question;
    dialog.showModal();
  });
  document.getElementById('dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  // A short, untimed knowledge check with immediate feedback.
  const questions = [
    { topic: 'جغرافية المكان', text: 'على أي ساحل تقع مدينة العريش؟', options: ['ساحل البحر المتوسط', 'ساحل البحر الأحمر', 'خليج السويس'], correct: 0, explanation: 'تقع العريش على الساحل المتوسطي لشمال سيناء.' },
    { topic: 'المياه والتضاريس', text: 'ما الوصف الأقرب لوادي العريش؟', options: ['مجرى مائي موسمي في سيناء', 'نهر دائم الجريان في الدلتا', 'قناة ملاحية صناعية'], correct: 0, explanation: 'وادي العريش مجرى موسمي يعبر شبه جزيرة سيناء نحو الساحل.' },
    { topic: 'قراءة الخرائط', text: 'ماذا تعني عادةً خطوط الكنتور المتقاربة؟', options: ['انحداراً أشد', 'سطحاً مستوياً تماماً', 'تغيّر لون الغطاء النباتي'], correct: 0, explanation: 'تقارب خطوط تساوي الارتفاع يدل عادةً على تغيّر ارتفاع سريع لمسافة أفقية قصيرة.' },
    { topic: 'نظم المعلومات الجغرافية', text: 'ما الفائدة الأساسية من تنظيم البيانات في طبقات GIS؟', options: ['مقارنة الظواهر المكانية وتحليلها', 'زيادة دقة الصورة تلقائياً', 'استبدال العمل الميداني دائماً'], correct: 0, explanation: 'الطبقات تجعل مقارنة المعالم والبيانات المكانية وتحليل علاقاتها أسهل.' },
    { topic: 'الجريان السطحي', text: 'في المحاكاة التعليمية، إلى أين يتجه الماء عادةً على السطح؟', options: ['نحو المناطق الأقل ارتفاعاً', 'نحو أعلى قمة دائماً', 'بعكس اتجاه الانحدار'], correct: 0, explanation: 'يتحرك الجريان بفعل الجاذبية باتجاه المناطق المنخفضة، مع تأثير عوامل أخرى في الواقع.' }
  ];
  let questionIndex = 0;
  let chosenAnswer = null;
  let answerLocked = false;
  let score = 0;
  const questionText = document.getElementById('question-text');
  const answerList = document.getElementById('answer-list');
  const quizButton = document.getElementById('quiz-submit');
  const feedback = document.getElementById('answer-feedback');
  function renderQuestion() {
    const question = questions[questionIndex];
    chosenAnswer = null;
    answerLocked = false;
    document.getElementById('quiz-count').textContent = `السؤال ${questionIndex + 1} من ${questions.length}`;
    document.getElementById('quiz-topic').textContent = question.topic;
    document.getElementById('quiz-progress').style.width = `${((questionIndex + 1) / questions.length) * 100}%`;
    questionText.textContent = question.text;
    feedback.textContent = '';
    feedback.className = 'answer-feedback';
    answerList.replaceChildren();
    const numerals = ['أ', 'ب', 'ج', 'د'];
    question.options.forEach((option, index) => {
      const button = document.createElement('button');
      button.className = 'answer-option';
      button.type = 'button';
      button.setAttribute('aria-pressed', 'false');
      const marker = document.createElement('span');
      marker.className = 'option-index';
      marker.textContent = numerals[index];
      const label = document.createElement('span');
      label.textContent = option;
      button.append(marker, label);
      button.addEventListener('click', () => {
        if (answerLocked) return;
        chosenAnswer = index;
        [...answerList.children].forEach(item => {
          item.classList.toggle('is-picked', item === button);
          item.setAttribute('aria-pressed', String(item === button));
        });
        quizButton.disabled = false;
      });
      answerList.append(button);
    });
    quizButton.textContent = 'تحقق من الإجابة ←';
    quizButton.disabled = true;
  }
  function showResults() {
    document.getElementById('quiz-count').textContent = 'اكتمل الاختبار';
    document.getElementById('quiz-topic').textContent = 'ملخص النتيجة';
    document.getElementById('quiz-progress').style.width = '100%';
    answerList.replaceChildren();
    feedback.textContent = '';
    questionText.innerHTML = `<div class="result-panel"><div class="result-score">${score} / ${questions.length}</div><h2>أحسنت، اكتملت المحاولة.</h2><p>${score === questions.length ? 'إجابات ممتازة؛ قراءة موفقة للمشهد.' : 'يمكنك إعادة المحاولة ومراجعة المفاهيم مرة أخرى.'}</p></div>`;
    quizButton.textContent = 'إعادة الاختبار ↺';
    quizButton.disabled = false;
  }
  function resetQuiz() {
    questionIndex = 0;
    score = 0;
    renderQuestion();
  }
  function handleQuizAction() {
    if (questionIndex >= questions.length) { resetQuiz(); return; }
    const question = questions[questionIndex];
    if (!answerLocked) {
      if (chosenAnswer === null) return;
      answerLocked = true;
      const correct = chosenAnswer === question.correct;
      if (correct) score++;
      [...answerList.children].forEach((button, index) => {
        button.disabled = true;
        if (index === question.correct) button.classList.add('is-correct');
        else if (index === chosenAnswer) button.classList.add('is-wrong');
      });
      feedback.textContent = `${correct ? 'إجابة صحيحة. ' : 'ليست الإجابة الصحيحة. '}${question.explanation}`;
      feedback.classList.toggle('is-wrong', !correct);
      quizButton.textContent = questionIndex === questions.length - 1 ? 'عرض النتيجة ←' : 'السؤال التالي ←';
      quizButton.disabled = false;
      return;
    }
    questionIndex++;
    if (questionIndex >= questions.length) showResults();
    else renderQuestion();
  }
  quizButton.addEventListener('click', handleQuizAction);
  document.getElementById('quiz-reset').addEventListener('click', resetQuiz);
  renderQuestion();

  // Local knowledge helper: predefined responses, without remote AI calls.
  const knowledge = [
    { keys: ['تقليدي', 'كارتوغراف', 'كارتوجراف', 'الشف', 'طاول', 'الرسم اليدوي'], answer: 'المرسم الكارتوغرافي والمساحي يجمع عادةً بين طاولات الرسم والشف، والخرائط الطبوغرافية والجيولوجية، والمجسمات التضاريسية وأدوات التدريب المساحي. تختلف التجهيزات الفعلية من مؤسسة لأخرى.' },
    { keys: ['مساح', 'تيودوليت', 'theodolite', 'الميزان', 'total station', 'gps', 'رصد', 'توتال'], answer: 'من الأجهزة المساحية الشائعة: الميزان لقياس فروق المناسيب، والتيودوليت لقياس الزوايا، ومحطة الرصد المتكاملة لقياس الزوايا والمسافات، وأجهزة GNSS/GPS لتحديد المواقع. تتطلب القياسات الدقيقة تدريباً ومعايرة مناسبة.' },
    { keys: ['كنتور', 'contour', 'خطوط الارتفاع'], answer: 'خط الكنتور يصل نقاطاً متساوية الارتفاع على الخريطة. تقارب الخطوط يشير عادةً إلى انحدار أشد، وتباعدها يدل غالباً على انحدار ألطف.' },
    { keys: ['استشعار', 'فضائي', 'اقمار', 'قمر صناعي', 'مرئي', 'erdas', 'envi', 'remote sensing'], answer: 'الاستشعار عن بعد هو جمع معلومات عن سطح الأرض من حساسات لا تلامسه مباشرةً، مثل حساسات الأقمار الصناعية. يمكن معالجة الصور وتحليلها بأدوات منها QGIS وENVI وERDAS Imagine بحسب المهمة والترخيص.' },
    { keys: ['qgis', 'arcgis', 'برنامج', 'برمج', 'التراخيص', 'gis software'], answer: 'QGIS برنامج حر ومفتوح المصدر لإعداد الخرائط وتحليل البيانات المكانية. ArcGIS Pro برنامج تجاري، وENVI وERDAS Imagine من الأدوات المستخدمة لمعالجة المرئيات؛ يلزم التحقق من التراخيص وشروط الاستخدام لكل برنامج.' },
    { keys: ['رقمي', 'معمل', 'حاسب', 'ماسح', 'طابع', 'plotter', 'مختبر'], answer: 'قد يضم المعمل الرقمي حواسيب مناسبة، وماسحات وطابعات خرائط، وبرمجيات لإدارة البيانات المكانية ومعالجة صور الأقمار الصناعية. تُستخدم هذه الأدوات في الخرائط الرقمية والمشروعات والتحليل المكاني، حسب التجهيزات المتاحة.' },
    { keys: ['نظم المعلومات', 'gis', 'مكاني', 'ملاءم', 'اطلس', 'الطبقات'], answer: 'نظم المعلومات الجغرافية تنظّم البيانات المرتبطة بالموقع في طبقات يمكن عرضها ومقارنتها وتحليلها، مثل طبقات الطرق والارتفاعات والمجاري. من تطبيقاتها تحليل الملاءمة وإنتاج الخرائط والأطالس الرقمية.' },
    { keys: ['سيل', 'مطر', 'الجريان', 'المحاكي', 'وادي', 'العريش'], answer: 'وادي العريش مجرى موسمي يتجه نحو ساحل البحر المتوسط. المحاكي في هذا الموقع تعليمي بصري مبسّط يستخدم مسارات افتراضية؛ ليس نموذج تنبؤ أو إنذار ولا يعتمد على قياسات ارتفاعات حقيقية.' },
    { keys: ['خريط', 'مجسم', 'تضاريس', 'الارتفاع'], answer: 'تساعد الخرائط والمجسمات في قراءة العلاقات المكانية وتمثيل شكل الأرض. يمكن استخدام خطوط الكنتور والقطاعات التضاريسية لفهم الارتفاع والانحدار، مع الرجوع إلى مصادر موثوقة للقياسات.' }
  ];
  const assistantForm = document.getElementById('assistant-form');
  const assistantQuestion = document.getElementById('assistant-question');
  const assistantMessages = document.getElementById('assistant-messages');
  function normalizeArabic(value) {
    return value.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/[ًٌٍَُِّْـ]/g, '');
  }
  function askLocalAssistant(question) {
    const trimmed = question.trim().slice(0, 300);
    if (!trimmed) return;
    const normalized = normalizeArabic(trimmed);
    const match = knowledge.find(item => item.keys.some(key => normalized.includes(normalizeArabic(key))));
    const reply = match ? match.answer : 'لم أجد إجابة جاهزة لهذا السؤال. جرّب السؤال عن المرسم التقليدي، الأجهزة المساحية، الكنتور، برامج GIS، المعمل الرقمي، الاستشعار عن بعد أو السيول.';
    function appendMessage(kind, text) {
      const wrapper = document.createElement('div');
      wrapper.className = `chat-message chat-${kind}`;
      const avatar = document.createElement('span');
      avatar.className = 'chat-avatar';
      avatar.textContent = kind === 'bot' ? '✳' : 'أنت';
      const content = document.createElement('div');
      const paragraph = document.createElement('p');
      paragraph.textContent = text;
      content.append(paragraph);
      wrapper.append(avatar, content);
      assistantMessages.append(wrapper);
    }
    appendMessage('user', trimmed);
    appendMessage('bot', reply);
    assistantQuestion.value = '';
    assistantMessages.scrollTop = assistantMessages.scrollHeight;
  }
  assistantForm.addEventListener('submit', event => { event.preventDefault(); askLocalAssistant(assistantQuestion.value); });
  document.querySelectorAll('[data-question]').forEach(button => button.addEventListener('click', () => askLocalAssistant(button.dataset.question)));

  // Local-only feedback storage; no response is sent to a server.
  const evaluationKey = 'arish-geography-lab-feedback-v1';
  const evaluationForm = document.getElementById('evaluation-form');
  const formStatus = document.getElementById('form-status');
  const clearEvaluationButton = document.getElementById('clear-evaluation');
  const notesInput = document.getElementById('eval-notes');
  const notesCount = document.getElementById('notes-count');
  function updateStoredEvaluationStatus() {
    let saved = null;
    try { saved = localStorage.getItem(evaluationKey); } catch (_) { /* Storage may be disabled. */ }
    clearEvaluationButton.hidden = !saved;
    if (saved) {
      try {
        const data = JSON.parse(saved);
        const date = new Date(data.savedAt).toLocaleDateString('ar-EG');
        formStatus.textContent = `يوجد تقييم محفوظ على هذا الجهاز (${date}). لا يصل إلى إدارة الجامعة.`;
      } catch (_) { formStatus.textContent = 'يوجد تقييم محفوظ محلياً على هذا الجهاز فقط.'; }
    }
  }
  notesInput.addEventListener('input', () => { notesCount.textContent = String(notesInput.value.length); });
  evaluationForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!evaluationForm.reportValidity()) return;
    const formData = new FormData(evaluationForm);
    const payload = {
      rating: formData.get('rating'),
      section: formData.get('section'),
      notes: formData.get('notes'),
      savedAt: new Date().toISOString()
    };
    try {
      localStorage.setItem(evaluationKey, JSON.stringify(payload));
      formStatus.textContent = 'حُفظ تقييمك في متصفح هذا الجهاز فقط. لم يتم إرساله إلى أي جهة.';
      formStatus.className = 'form-status is-success';
      clearEvaluationButton.hidden = false;
      showToast('تم حفظ التقييم محلياً على هذا الجهاز.');
    } catch (_) {
      formStatus.textContent = 'تعذر استخدام التخزين المحلي في هذا المتصفح؛ لم يُرسل التقييم إلى أي جهة.';
      formStatus.className = 'form-status is-error';
    }
  });
  clearEvaluationButton.addEventListener('click', () => {
    try { localStorage.removeItem(evaluationKey); } catch (_) { /* Nothing to clear if storage is unavailable. */ }
    evaluationForm.reset();
    notesCount.textContent = '0';
    formStatus.textContent = 'تم مسح التقييم المحفوظ من هذا الجهاز.';
    formStatus.className = 'form-status';
    clearEvaluationButton.hidden = true;
  });
  updateStoredEvaluationStatus();

  // Small, non-blocking confirmation messages.
  const toast = document.getElementById('toast');
  let toastTimeout;
  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => toast.classList.remove('is-visible'), 3300);
  }
  resetElevations();
  void activePanel;
})();
