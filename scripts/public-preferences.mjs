/** Shared preference keys match the React application. Public copy stays readable without JavaScript. */
const icon = (content, size = 15) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${content}</svg>`
const sun = icon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>')
const moon = icon('<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>')
const monitor = icon('<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>')
const globe = icon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z"/>', 14)
export const preferenceControls = `<div class="public-preferences"><div class="theme-selector public-choice" role="group" aria-label="Apariencia"><button type="button" title="Claro" aria-label="Usar modo claro" data-theme-choice="light" aria-pressed="false">${sun}<span>Claro</span></button><button type="button" title="Oscuro" aria-label="Usar modo oscuro" data-theme-choice="dark" aria-pressed="false">${moon}<span>Oscuro</span></button><button type="button" title="Sistema" aria-label="Usar modo sistema" data-theme-choice="system" aria-pressed="true">${monitor}<span>Sistema</span></button></div><div class="theme-selector language-selector public-choice" role="group" aria-label="Idioma"><span class="language-icon" aria-hidden="true">${globe}</span><button type="button" data-language-choice="es" lang="es" title="Español" aria-label="Cambiar a español" aria-pressed="true"><img class="language-flag" src="/flags/co.svg" alt="" aria-hidden="true" width="24" height="16"></button><button type="button" data-language-choice="en" lang="en" title="English" aria-label="Switch to English" aria-pressed="false"><img class="language-flag" src="/flags/us.svg" alt="" aria-hidden="true" width="24" height="16"></button></div></div>`

export const preferenceBootstrap = `<script>(()=>{let theme;try{theme=localStorage.getItem('acciones-ud.theme')}catch{}document.documentElement.dataset.theme=theme==='light'||theme==='dark'?theme:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'})()</script>`

const english = {
  'Saltar al contenido': 'Skip to content', 'Cómo funciona': 'How it works', 'Aprender': 'Learn', 'Iniciar sesión': 'Sign in', 'Claro': 'Light', 'Oscuro': 'Dark', 'Sistema': 'System',
  'Usar modo claro': 'Use light mode', 'Usar modo oscuro': 'Use dark mode', 'Usar modo sistema': 'Use system mode',
  'EL MERCADO, A TU RITMO': 'THE MARKET, AT YOUR PACE', 'Simulador de trading.': 'A trading simulator.', 'Aprende haciendo.': 'Learn by doing.',
  'Explora el mercado de acciones de Estados Unidos, interpreta sus gráficas y practica tus primeras órdenes con dinero virtual.': 'Explore the US stock market, understand its charts and practice your first orders with virtual money.',
  'Crear mi cuenta': 'Create my account', 'Conocer la plataforma': 'Explore the platform', 'Fondos virtuales. Operaciones en Alpaca Paper.': 'Virtual funds. Trades through Alpaca Paper.',
  'Un espacio de práctica, con el dato siempre a la vista.': 'A space to practice, with the data always in view.',
  'UNA LECTURA MÁS CLARA': 'A CLEARER VIEW', 'Del dato a la decisión de práctica.': 'From data to a practice decision.', 'Velas': 'Candlesticks', 'Volumen': 'Volume', 'Vista ilustrativa': 'Illustrative view',
  'Ejemplo ilustrativo de una gráfica de velas y volumen': 'Illustrative candlestick and volume chart',
  'Velas verdes y rojas representan variaciones de precio, con sus barras de volumen debajo. Los valores son ilustrativos, no cotizaciones actuales ni resultados de inversión.': 'Green and red candlesticks represent price changes, with volume bars below. Values are illustrative, not current quotes or investment results.',
  'PRECIO': 'PRICE', 'VOLUMEN': 'VOLUME', 'Ilustración educativa. La aplicación muestra la fecha y la fuente de sus datos.': 'Educational illustration. The application shows the date and source of its data.',
  'Gráficas de velas y volumen': 'Candlestick and volume charts', 'Órdenes de mercado y límite': 'Market and limit orders', 'Portafolio e historial': 'Portfolio and history',
  'ENTIENDE EL RECORRIDO COMPLETO': 'UNDERSTAND THE WHOLE JOURNEY', 'Antes de operar,': 'Before trading,', 'aprende a observar.': 'learn to observe.',
  'Acciones UD es un simulador de trading para recorrer una operación de principio a fin: elegir un instrumento, leer su gráfica, preparar una orden y revisar qué ocurrió. El saldo de práctica te permite concentrarte en el funcionamiento de la plataforma y en las preguntas que quieres resolver.': 'Acciones UD is a trading simulator that takes you through an order from start to finish: choose an instrument, read its chart, prepare an order and review what happened. Your practice balance lets you focus on how the platform works and the questions you want to answer.',
  'Las cotizaciones y las velas utilizan Alpaca IEX, una cobertura parcial del mercado estadounidense. Las órdenes se procesan en Alpaca Paper, un entorno de ejecución simulada. La práctica te ayuda a entender el proceso; sus resultados no garantizan resultados con dinero real.': 'Quotes and candlesticks use Alpaca IEX, which provides partial coverage of the US market. Orders are processed through Alpaca Paper, a simulated trading environment. Practice helps you understand the process; its results do not guarantee results with real money.',
  'Cada sesión puede empezar con una pregunta concreta: cómo cambia el estado de una orden, qué muestra una vela o dónde aparece un movimiento. Las guías públicas te ayudan a conectar estos conceptos con el recorrido de la aplicación, antes y después de entrar a tu cuenta.': 'Every session can start with a specific question: how an order changes status, what a candlestick shows or where a transaction appears. The public guides connect these concepts with the application, before and after you sign in.',
  'Cuenta': 'Account', 'Crea tu espacio.': 'Create your space.', 'Regístrate y completa la verificación de acceso. Desde tu cuenta puedes consultar el mercado, tus fondos y el historial de tus operaciones.': 'Register and verify your access. From your account, you can explore the market, your funds and your order history.',
  'Mercado': 'Market', 'Lee antes de actuar.': 'Read before you act.', 'Elige un instrumento del catálogo habilitado. Compara períodos, inspecciona apertura, máximo, mínimo y cierre, y consulta el volumen de cada vela.': 'Choose an instrument from the available catalog. Compare periods, inspect open, high, low and close prices, and check each candlestick’s volume.',
  'Práctica': 'Practice', 'Sigue cada orden.': 'Follow every order.', 'Agrega saldo virtual a tu cuenta, prepara una compra o venta y revisa sus estados. Contrasta la solicitud con las ejecuciones y los movimientos registrados.': 'Add virtual funds, prepare a buy or sell order and follow its status. Compare your request with its executions and recorded transactions.',
  'IDEAS CLARAS, PASO A PASO': 'CLEAR IDEAS, STEP BY STEP', 'Empieza por entender.': 'Start with understanding.', 'Guías breves para conectar lo que lees': 'Short guides to connect what you read', 'con lo que puedes practicar.': 'with what you can practice.',
  'Leer el mercado': 'Reading the market', 'Cómo leer velas japonesas: apertura, cierre y volumen': 'How to read candlesticks: open, close and volume',
  'Una vela reúne los precios de un intervalo. Aprende a leerla antes de interpretar lo que ocurre alrededor.': 'A candlestick brings together prices over a period. Learn to read it before interpreting the wider picture.',
  '6 min de lectura': '6 min read', '5 min de lectura': '5 min read', 'Leer guía': 'Read guide',
  'Entender una orden': 'Understanding an order', 'Orden de mercado y orden límite: qué cambia al operar': 'Market and limit orders: what changes when you trade',
  'El último precio observado y el precio de una ejecución son datos distintos. El tipo de orden define cómo expresas tu intención.': 'The last observed price and an execution price are different data points. The order type defines how you express your intent.',
  'Empezar con criterio': 'Getting started thoughtfully', 'Cómo practicar trading con dinero virtual en Acciones UD': 'How to practice trading with virtual money in Acciones UD',
  'Practicar tiene más sentido cuando sabes qué quieres aprender. Empieza por el recorrido completo de una operación.': 'Practice means more when you know what you want to learn. Start with the full journey of a trade.',
  'LO QUE CONVIENE SABER': 'GOOD TO KNOW', 'Preguntas frecuentes.': 'Frequently asked questions.', 'Un punto de partida para reconocer': 'A starting point for understanding', 'el alcance de tu espacio de práctica.': 'what your practice space offers.',
  '¿Estoy invirtiendo dinero real?': 'Am I investing real money?',
  'Acciones UD utiliza fondos virtuales para practicar y envía las órdenes al entorno Alpaca Paper. Los movimientos del saldo de práctica no representan transferencias bancarias ni compras de acciones con dinero real.': 'Acciones UD uses virtual funds for practice and sends orders to Alpaca Paper. Changes to your practice balance do not represent bank transfers or stock purchases with real money.',
  '¿Qué puedo hacer en la plataforma?': 'What can I do on the platform?',
  'Puedes explorar los instrumentos habilitados, consultar cotizaciones y gráficas, preparar órdenes, revisar estados y ejecuciones, y seguir tu portafolio y los movimientos del saldo virtual. El acceso a las funciones adicionales se describe dentro de la aplicación.': 'You can explore available instruments, view quotes and charts, prepare orders, review statuses and executions, and follow your portfolio and virtual balance transactions. Additional features are described within the application.',
  '¿Por qué a veces veo una sesión anterior?': 'Why do I sometimes see a previous session?',
  'El mercado tiene horarios, fines de semana y festivos. Cuando no hay una sesión nueva, la gráfica puede mostrar la última fecha con datos disponibles. Revisa la fecha de la vela y el estado del mercado antes de interpretar el gráfico.': 'The market has trading hours, weekends and holidays. When there is no new session, the chart may show the most recent date with available data. Check the candlestick date and market status before interpreting it.',
  '¿De dónde provienen los datos de las gráficas?': 'Where does chart data come from?',
  'La plataforma utiliza Alpaca IEX. IEX es una bolsa concreta y su cobertura no representa el conjunto consolidado de todas las bolsas estadounidenses. La interfaz identifica la fuente y la fecha de los datos.': 'The platform uses Alpaca IEX. IEX is a specific exchange, and its coverage does not represent the consolidated US market. The interface identifies the source and date of its data.',
  '¿Una ganancia simulada asegura el mismo resultado después?': 'Does a simulated gain guarantee the same result later?',
  'No. Una simulación sirve para aprender el proceso y sus condiciones. Sus ejecuciones y resultados pueden diferir de una operación con dinero real. Las guías son material educativo y no una recomendación de compra o venta.': 'No. A simulation helps you learn the process and its conditions. Its executions and results can differ from real-money trades. The guides are educational material, not recommendations to buy or sell.',
  'TU SIGUIENTE PASO': 'YOUR NEXT STEP', 'Haz espacio para aprender.': 'Make room to learn.', 'Empieza con una pregunta, practica una operación': 'Start with a question, practice a trade', 'y revisa su recorrido.': 'and follow its journey.',
  'Empezar en Acciones UD': 'Start with Acciones UD', 'Una forma de entender el mercado,': 'A way to understand the market,', 'operación a operación.': 'one trade at a time.', 'Entrar a mi espacio': 'Go to my space',
  'Acciones UD · Plataforma de práctica con fondos virtuales.': 'Acciones UD · A practice platform with virtual funds.', 'Datos Alpaca IEX · Ejecución simulada en Alpaca Paper.': 'Alpaca IEX data · Simulated execution through Alpaca Paper.',
  'Acciones UD | Simulador de trading con dinero virtual': 'Acciones UD | Trading simulator with virtual money',
  'Apariencia': 'Appearance', 'Idioma': 'Language', 'Navegación principal': 'Main navigation', 'Acciones UD, inicio': 'Acciones UD, home', 'Funciones de la plataforma': 'Platform features', 'Cómo empezar': 'Getting started',
}

export function createPreferencesScript(additionalTranslations = {}) {
  const dictionary = JSON.stringify({ ...english, ...additionalTranslations }).replace(/</g, '\\u003c')
  return `(() => {
  const translations = ${dictionary};
  const root = document.documentElement;
  const originalText = new Map();
  const originalAttributes = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walk.nextNode())) {
    if (!node.parentElement.closest('script,style,[data-language-choice]')) originalText.set(node, node.nodeValue);
  }
  for (const element of document.querySelectorAll('[aria-label],[title]')) for (const attribute of ['aria-label', 'title']) if (element.hasAttribute(attribute)) originalAttributes.push([element, attribute, element.getAttribute(attribute)]);
  const originalTitle = document.title;
  const saved = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const store = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  let language = saved('acciones-ud.language') === 'en' ? 'en' : 'es';
  const media = matchMedia('(prefers-color-scheme: dark)');
  const normalizeTheme = value => value === 'light' || value === 'dark' ? value : 'system';
  let theme = normalizeTheme(saved('acciones-ud.theme'));
  function applyTheme() {
    const current = theme === 'light' || theme === 'dark' ? theme : media.matches ? 'dark' : 'light';
    root.dataset.theme = current;
    root.style.colorScheme = current;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', current === 'dark' ? '#0c0c0e' : '#f4f7fc');
    for (const button of document.querySelectorAll('[data-theme-choice]')) button.setAttribute('aria-pressed', String(button.dataset.themeChoice === theme));
  }
  function applyLanguage() {
    root.lang = language;
    for (const [text, original] of originalText) {
      const phrase = original.trim();
      text.nodeValue = language === 'en' && translations[phrase] ? original.replace(phrase, translations[phrase]) : original;
    }
    for (const [element, attribute, original] of originalAttributes) element.setAttribute(attribute, language === 'en' ? translations[original] || original : original);
    document.title = language === 'en' ? translations[originalTitle] || originalTitle : originalTitle;
    for (const button of document.querySelectorAll('[data-language-choice]')) button.setAttribute('aria-pressed', String(button.dataset.languageChoice === language));
  }
  for (const button of document.querySelectorAll('[data-theme-choice]')) button.addEventListener('click', () => { theme = button.dataset.themeChoice; store('acciones-ud.theme', theme); applyTheme(); });
  for (const button of document.querySelectorAll('[data-language-choice]')) button.addEventListener('click', () => { language = button.dataset.languageChoice; store('acciones-ud.language', language); applyLanguage(); });
  media.addEventListener('change', applyTheme);
  window.addEventListener('storage', event => {
    if (event.key === 'acciones-ud.theme' || event.key === null) { theme = normalizeTheme(event.newValue); applyTheme(); }
    if (event.key === 'acciones-ud.language' || event.key === null) { language = event.newValue === 'en' ? 'en' : 'es'; applyLanguage(); }
  });
  applyTheme(); applyLanguage();
})();\n`
}
