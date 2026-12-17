// خريطة الأدوات (نموذج «كلمة»): أربعة تبويبات حسب نوع العمل، وفي كل تبويب أدواته الرئيسية،
// ولكل أداة أوامرها (تظهر في صف صفحة العزل وفي القائمة السياقية).
// الأسماء كلمة واحدة تظهر فقط عند الضغط المطوّل. والشرح (hint) لا يظهر في البرنامج، بل في ملفي الدليل.
export const TABS = [
  { id: 'edit', label: 'تحرير', icon: 'Scissors', tools: [
    { id: 'cut', icon: 'Scissors', label: 'قص', hint: 'يحذف المحدد ويحفظه للصق.', key: 'Ctrl+X' },
    { id: 'copy', icon: 'Copy', label: 'نسخ', hint: 'ينسخ المحدد.', key: 'Ctrl+C' },
    { id: 'paste', icon: 'ClipboardPaste', label: 'لصق', hint: 'يلصق المنسوخ عند المؤشر.', key: 'Ctrl+V' },
    { id: 'del', icon: 'Trash2', label: 'حذف', hint: 'يحذف المحدد ويصل ما قبله بما بعده.', key: 'Delete' },
    { id: 'split', icon: 'SquareSplitHorizontal', label: 'تقسيم', hint: 'يقسم الصوت إلى أجزاء.', key: 'S', cmds: [
      ['cursor', 'TextCursor', 'المؤشر', 'عند المؤشر أو عند طرفي التحديد.'],
      ['markers', 'Flag', 'العلامات', 'عند كل العلامات.'],
      ['silences', 'Hourglass', 'السكتات', 'عند السكتات تلقائيًا.']] },
    { id: 'dupPart', icon: 'CopyPlus', label: 'تكرار', hint: 'يضيف نسخة من الجزء المحدد بعده مباشرة.', key: 'Ctrl+D' },
    { id: 'trim', icon: 'Crop', label: 'إبقاء', hint: 'يحذف كل ما عدا المحدد.' },
    { id: 'shorten', icon: 'Shrink', label: 'تقصير', hint: 'يحذف المحدد ويصل الطرفين بتلاشٍ متقاطع فلا يُسمع القطع.', cmds: [['len', 'Timer', 'التلاشي', 'طول التلاشي المتقاطع.']] },
    { id: 'removeSilences', icon: 'Hourglass', label: 'سكتات', hint: 'يكتشف الصمت الطويل ويحذفه.', cmds: [
      ['min', 'Timer', 'المدة', 'أقل مدة للسكتة.'], ['keep', 'Minimize2', 'الباقي', 'ما يبقى من كل سكتة.'], ['thr', 'VolumeX', 'الهدوء', 'حد الهدوء بالديسيبل.'],
      ['repeats', 'ScanSearch', 'التكرار', 'يكشف الأجزاء المكررة في الأغنية لتحذف ما تريد منها.']] },
    { id: 'silence', icon: 'Minus', label: 'صمت', hint: 'يُدرج صمتًا عند المؤشر.', cmds: [['dur', 'Timer', 'المدة', 'مدة الصمت.']] },
    { id: 'marker', icon: 'Flag', label: 'علامة', hint: 'علامات للتنقل والتقسيم.', key: 'M', cmds: [
      ['add', 'BookmarkPlus', 'إضافة', 'علامة عند المؤشر.'], ['prev', 'ChevronRight', 'السابقة', 'الانتقال إلى العلامة السابقة.'], ['next', 'ChevronLeft', 'التالية', 'الانتقال إلى العلامة التالية.'],
      ['sel', 'Brackets', 'تحديد', 'تحديد ما بين العلامة والتي تليها.'], ['ren', 'Pencil', 'تسمية', 'تسمية العلامة.'], ['delm', 'BookmarkX', 'حذف', 'حذف العلامة.']] },
  ] },
  { id: 'fx', label: 'مؤثرات', icon: 'Sparkles', tools: [
    { id: 'speed', icon: 'Gauge', label: 'سرعة', hint: 'تغيير السرعة بالنسبة المئوية، مع بقاء الطبقة أو تغيرها.', cmds: [
      ['p-20', '', '−20%', ''], ['p-10', '', '−10%', ''], ['p-5', '', '−5%', ''], ['p-2', '', '−2%', ''], ['p2', '', '+2%', ''], ['p5', '', '+5%', ''], ['p10', '', '+10%', ''], ['p20', '', '+20%', 'نسب جاهزة.'],
      ['pct', 'Percent', 'نسبة', 'نسبة مخصصة.'], ['tape', 'Disc3', 'الطبقة', 'تتغير الطبقة مع السرعة (مثل الشريط القديم).'], ['dur', 'Clock', 'المدة', 'مطابقة مدة محددة بالثواني.'],
      ['from', 'ArrowDownRight', 'البداية', 'سرعة تدريجية: سرعة البداية.'], ['to', 'ArrowUpLeft', 'النهاية', 'سرعة تدريجية: سرعة النهاية.'], ['curve', 'Spline', 'منحنى', 'منحنى سرعة ترسمه بإصبعك.'], ['pitch', 'Music2', 'نغمة', 'تغيير الطبقة وحدها بأنصاف النغمات.']] },
    { id: 'fade', icon: 'Sunset', label: 'تلاشٍ', hint: 'تلاشي الدخول والخروج، والتدرج إلى مستوى محدد، والتلاشي المتقاطع بين جزأين.', cmds: [
      ['in', 'TrendingUp', 'دخول', 'يبدأ الصوت من الصمت.'], ['out', 'TrendingDown', 'خروج', 'ينتهي الصوت إلى الصمت.'], ['len', 'Timer', 'المدة', 'مدة التلاشي.'],
      ['ramp', 'ChartNoAxesCombined', 'تدرج', 'تدرج إلى مستوى محدد ثم البقاء عليه.'], ['rfrom', 'ArrowDownRight', 'من', 'مستوى البداية.'], ['rto', 'ArrowUpLeft', 'إلى', 'المستوى الجديد.'],
      ['xfade', 'Blend', 'متقاطع', 'تلاشٍ متقاطع مع الجزء التالي.'], ['shape', 'Spline', 'الشكل', 'خطي، ناعم، سريع ثم بطيء، بطيء ثم سريع.']] },
    { id: 'level', icon: 'Volume2', label: 'مستوى', hint: 'رفع الصوت وخفضه، والتطبيع، والضاغط، وخط الغلاف.', cmds: [
      ['gain', 'Volume1', 'رفع', 'رفع أو خفض بالديسيبل.'], ['norm', 'ChartColumnBig', 'تطبيع', 'رفع أعلى قمة إلى مستوى محدد.'],
      ['comp', 'FoldVertical', 'ضاغط', 'يقرّب الأصوات العالية والمنخفضة.'], ['cth', 'ArrowDownToLine', 'العتبة', 'عتبة الضاغط.'], ['cra', 'Divide', 'النسبة', 'نسبة الضاغط.'], ['cmk', 'ArrowUpToLine', 'التعويض', 'تعويض المستوى بعد الضغط.'],
      ['env', 'Activity', 'غلاف', 'خط الغلاف: نقاط تسحبها لرفع الصوت وخفضه عبر الزمن.'], ['envx', 'Eraser', 'مسح', 'مسح خط الغلاف.']] },
    { id: 'eq', icon: 'SlidersVertical', label: 'ضبط', hint: 'المعادل: ضخم ووسط وحاد، وقوالب الآلات، وعشرة نطاقات.', cmds: [
      ['bass', 'AudioLines', 'ضخم', ''], ['mid', 'AudioWaveform', 'وسط', ''], ['treble', 'Activity', 'حاد', 'المعادل البسيط.'],
      ['drumsUp', 'Drum', 'طبول', 'إبراز الطبول.'], ['drumsDown', 'Drumstick', 'هادئ', 'تخفيف الطبول.'], ['violin', 'Guitar', 'كمان', 'إبراز الكمان.'], ['piano', 'Piano', 'بيانو', 'إبراز البيانو.'], ['clear', 'Mic', 'صوت', 'صوت أوضح.'],
      ['bassUp', 'Speaker', 'باص', 'باص أقوى.'], ['deharsh', 'Ear', 'نعومة', 'تخفيف الحدة المزعجة.'], ['phone', 'Phone', 'هاتف', 'صوت هاتف.'], ['radio', 'Radio', 'راديو', 'راديو قديم.'], ['amount', 'Percent', 'القوة', 'قوة القالب.'],
      ['bands', 'SlidersHorizontal', 'نطاقات', 'المعادل المتقدم بعشرة نطاقات (31 هرتز إلى 16 ك.هرتز).']] },
    { id: 'space', icon: 'Headphones', label: 'تموج', hint: 'التوزيع بين السماعتين، والتموج التلقائي، وخط التوزيع، والاتساع.', cmds: [
      ['pan', 'MoveHorizontal', 'توزيع', 'يمين أو يسار (للمسار أو للجزء المحدد).'], ['auto', 'Waves', 'تموج', 'تموج تلقائي بين السماعتين.'], ['rate', 'Gauge', 'السرعة', 'سرعة التموج.'],
      ['beat', 'Metronome', 'الإيقاع', 'التموج مع الإيقاع.'], ['depth', 'ArrowDownUp', 'العمق', 'عمق التموج.'], ['width', 'UnfoldHorizontal', 'اتساع', 'تضييق الصوت أو توسيعه.'],
      ['penv', 'Spline', 'خط', 'خط التوزيع عبر الزمن.'], ['penvx', 'Eraser', 'مسح', 'مسح خط التوزيع.']] },
    { id: 'echo', icon: 'Repeat2', label: 'صدى', hint: 'تكرار الصوت بعد زمن محدد.', cmds: [['time', 'Timer', 'الزمن', ''], ['fb', 'Repeat', 'التكرار', ''], ['mix', 'Blend', 'القوة', '']] },
    { id: 'reverb', icon: 'Church', label: 'تردد', hint: 'إحساس المكان: غرفة، قاعة، مسجد، فضاء.', cmds: [
      ['room', 'Sofa', 'غرفة', ''], ['hall', 'Building2', 'قاعة', ''], ['mosque', 'Landmark', 'مسجد', ''], ['spacev', 'Rocket', 'فضاء', ''], ['mix', 'Blend', 'القوة', 'قوة التردد.']] },
    { id: 'noise', icon: 'Wind', label: 'ضوضاء', hint: 'إزالة الضوضاء الثابتة وطنين الكهرباء.', cmds: [
      ['denoise', 'Wind', 'ضوضاء', 'إزالة الضوضاء الثابتة (مروحة، هسهسة).'], ['strength', 'Gauge', 'القوة', 'قوة الإزالة.'],
      ['hum', 'Zap', 'طنين', 'إزالة طنين الكهرباء (تلقائي).'], ['h60', '', '60', 'طنين 60 هرتز.'], ['h50', '', '50', 'طنين 50 هرتز.']] },
    { id: 'reverse', icon: 'FlipHorizontal2', label: 'عكس', hint: 'يعكس المحدد فيُسمع من آخره إلى أوله.' },
  ] },
  { id: 'track', label: 'مسار', icon: 'Rows2', tools: [
    { id: 'add', icon: 'Plus', label: 'إضافة', hint: 'إضافة مسار: فارغ، أو من ملف، أو بالتسجيل.', cmds: [
      ['file', 'folder', 'ملف', 'ملف صوتي في مسار جديد.'], ['studio', 'studio', 'استوديو', 'من معرض الجوال (الأصوات والمقاطع) في مسار جديد.'], ['rec', 'Mic', 'تسجيل', 'تسجيل بالميكروفون فوق المسارات الأخرى.'], ['empty', 'Square', 'فارغ', 'مسار فارغ.']] },
    { id: 'mainBg', icon: 'Crown', label: 'رئيسي', hint: 'المسار المحدد رئيسي، والآخر خلفية تنخفض تلقائيًا تحته.', cmds: [['lvl', 'Volume1', 'الخلفية', 'مستوى الخلفية تحت الرئيسي.'], ['sens', 'Ear', 'الحساسية', '']] },
    { id: 'trackLevel', icon: 'SlidersHorizontal', label: 'مستوى', hint: 'مستوى المسار، وتوزيعه، وكتمه، ولونه، واسمه.', cmds: [
      ['vol', 'Volume2', 'المستوى', ''], ['tpan', 'MoveHorizontal', 'توزيع', ''], ['mute', 'VolumeX', 'كتم', ''], ['solo', 'Headphones', 'منفرد', ''], ['color', 'Palette', 'لون', 'لون المسار (ثلاثة منزلقات).'],
      ['rename', 'Pencil', 'اسم', ''], ['dupt', 'CopyPlus', 'تكرار', 'تكرار المسار.'], ['delt', 'Trash2', 'حذف', 'حذف المسار.']] },
    { id: 'merge', icon: 'Merge', label: 'دمج', hint: 'يدمج المسارات المسموعة في مسار واحد (ملف واحد)، وتُكتم الأصول.' },
    { id: 'rhythm', icon: 'Metronome', label: 'إيقاع', hint: 'اكتشاف الإيقاع والمقام، والشبكة، والمحاذاة مع الإيقاع.', cmds: [
      ['bpm', 'Timer', 'اكتشاف', 'اكتشاف الإيقاع والمقام.'], ['grid', 'Grid3x3', 'شبكة', ''], ['magnet', 'Magnet', 'التصاق', ''], ['tempo', 'Gauge', 'سرعة', 'مطابقة سرعة الجزء مع إيقاع الأغنية.'],
      ['key', 'Music', 'مقام', 'مطابقة طبقة الجزء مع مقام الأغنية.'], ['snap', 'AlignHorizontalJustifyStart', 'محاذاة', 'محاذاة الجزء مع أقرب نبضة.']] },
    { id: 'moveTool', icon: 'Move', label: 'تحريك', hint: 'سحب الأجزاء زمنيًا أو إلى المسار الآخر.' },
  ] },
  { id: 'sep', label: 'فصل', icon: 'GitFork', tools: [
    { id: 'separate', icon: 'Split', label: 'فصل', hint: 'فصل الأغنية إلى المغني والموسيقى (أو أربعة مسارات).', cmds: [
      ['two', '', '2', 'مغنٍّ وموسيقى.'], ['four', '', '4', 'مغنٍّ، طبول، باص، بقية.'], ['stems', 'FolderInput', 'استيراد', 'استيراد مسارات مفصولة جاهزة.']] },
    { id: 'vocals', icon: 'MicVocal', label: 'مغنٍّ', hint: 'مستوى صوت المغني بعد الفصل.' },
    { id: 'music', icon: 'Guitar', label: 'موسيقى', hint: 'مستوى الموسيقى بعد الفصل.' },
    { id: 'keepVocals', icon: 'UserRound', label: 'المغني', hint: 'إبقاء صوت المغني وحده.' },
    { id: 'keepMusic', icon: 'Music4', label: 'الموسيقى', hint: 'إبقاء الموسيقى وحدها (وقبل الفصل: حذف المركز سريعًا).' },
  ] },
];

/** أوامر البيت (أعلى يسار الشاشة) */
export const HOME_ITEMS = [
  { id: 'newProject', icon: 'FilePlus2', label: 'جديد', hint: 'مشروع جديد يطلب الصوت مباشرة.' },
  { id: 'open', icon: 'FolderOpen', label: 'فتح', hint: 'فتح مشروع سابق أو ملف صوتي.', key: 'Ctrl+O' },
  { id: 'save', icon: 'Save', label: 'حفظ', hint: 'حفظ المشروع.', key: 'Ctrl+S' },
  { id: 'saveAs', icon: 'SaveAll', label: 'حفظ باسم', hint: 'الاسم والصيغة: MP3، WAV، OGG، M4A، أو كل مسار منفصلًا، أو إلى «مشهد»، أو مشاركة.', key: 'Ctrl+Shift+S' },
  { id: 'settings', icon: 'Settings', label: 'إعدادات', hint: 'الواجهة، والسمة، والإيماءات، والدليل.' },
  { id: 'quit', icon: 'LogOut', label: 'إنهاء', hint: 'حفظ وإغلاق البرنامج.' },
];

/** الشريط العلوي (يمين الشاشة) */
export const TOP_ITEMS = [
  { id: 'selectTool', icon: 'SquareDashed', label: 'تحديد', hint: 'تحديد الكل، أو إلغاء التحديد.' },
  { id: 'replay', icon: 'RotateCcw', label: 'إعادة', hint: 'إعادة تشغيل المحدد.', key: 'L' },
  { id: 'zoom', icon: 'Search', label: 'عدسة', hint: 'تكبير، تصغير، ملاءمة.' },
  { id: 'undo', icon: 'Undo2', label: 'تراجع', hint: 'تراجع خطوة (أو لمسة بإصبعين).', key: 'Ctrl+Z' },
  { id: 'redo', icon: 'Redo2', label: 'تقدم', hint: 'تقدم خطوة (أو لمسة بثلاث أصابع).', key: 'Ctrl+Y' },
  { id: 'play', icon: 'Play', label: 'تشغيل', hint: 'تشغيل وإيقاف (أو معاينة الأداة في صفحة العزل).', key: 'Space' },
];

export const TOOL_INDEX = new Map(TABS.flatMap((t) => t.tools.map((x) => [x.id, { ...x, tab: t.id }])));
