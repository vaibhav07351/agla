// Viewer page copy in English and Hindi. Same voice as the app (frontend/src/shared/i18n).
// Placeholders: {name}. Hindi uses Western digits (product rule).

export const strings = {
  en: {
    title: 'Agla trip',
    langSwitch: 'हिंदी',
    langSwitchLabel: 'Switch to Hindi',
    loading: 'Loading the trip',
    tripTo: 'Trip to {station}',
    kindLive: 'Live',
    kindEstimated: 'Estimated',
    kindWaiting: 'Estimated, waiting for the first update',
    kindArrived: 'Arrived',
    nowAt: 'Now',
    next: 'Next: {station}',
    lastConfirmed: 'Last confirmed {time} at {station}',
    noConfirmYet: 'No update from the phone yet. Shown from the timetable.',
    arrivesAt: 'Arrives about {time}',
    arrivesIn: 'in {mins} min',
    arrivesSoon: 'any minute now',
    arrivedAt: 'Arrived at {station} at {time}',
    arrivalUnknown: 'Arrival time unknown',
    leaveTitle: 'When should I leave?',
    leaveLabel: 'Minutes to reach {station}',
    leaveLess: 'One minute less',
    leaveMore: 'One minute more',
    leaveAt: 'Leave at {time}',
    leaveNow: 'Leave now',
    alarmSet: 'Alarm',
    alarmRinging: 'Waking up: {station} is next',
    routeTitle: 'Route',
    changeTo: 'Change to {line}',
    stopsLeft: '{n} stops to go',
    oneStopLeft: '1 stop to go',
    offline: 'Cannot reach Agla. Showing the last update; trying again.',
    endedTitle: 'This trip link has ended',
    endedBody:
      'The trip finished, sharing was stopped, or the link is not complete. Ask for a new link if the trip is still going.',
    footer: 'Agla shares stations only, never an exact location. The link stops working when the trip ends.',
    themeLabel: 'Theme',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeSystem: 'Auto',
  },
  hi: {
    title: 'अगला यात्रा',
    langSwitch: 'English',
    langSwitchLabel: 'अंग्रेज़ी में बदलें',
    loading: 'यात्रा खुल रही है',
    tripTo: '{station} तक की यात्रा',
    kindLive: 'लाइव',
    kindEstimated: 'अनुमान',
    kindWaiting: 'अनुमान, पहले अपडेट का इंतज़ार',
    kindArrived: 'पहुँच गए',
    nowAt: 'अभी',
    next: 'अगला: {station}',
    lastConfirmed: 'आखिरी पक्की जगह {time} पर {station}',
    noConfirmYet: 'फ़ोन से अभी कोई अपडेट नहीं आया। समय-सारणी से दिखाया गया है।',
    arrivesAt: 'लगभग {time} पर पहुँचेंगे',
    arrivesIn: '{mins} मिनट में',
    arrivesSoon: 'बस पहुँचने वाले हैं',
    arrivedAt: '{time} पर {station} पहुँच गए',
    arrivalUnknown: 'पहुँचने का समय पता नहीं',
    leaveTitle: 'मुझे कब निकलना चाहिए?',
    leaveLabel: '{station} पहुँचने में कितने मिनट',
    leaveLess: 'एक मिनट कम',
    leaveMore: 'एक मिनट ज़्यादा',
    leaveAt: '{time} पर निकलें',
    leaveNow: 'अभी निकलें',
    alarmSet: 'अलार्म',
    alarmRinging: 'जगाया जा रहा है: अगला स्टेशन {station}',
    routeTitle: 'रास्ता',
    changeTo: '{line} में बदलें',
    stopsLeft: '{n} स्टेशन बाकी',
    oneStopLeft: '1 स्टेशन बाकी',
    offline: 'अगला से संपर्क नहीं हो पा रहा। आखिरी अपडेट दिखा रहे हैं; फिर कोशिश जारी है।',
    endedTitle: 'यह यात्रा लिंक बंद हो चुका है',
    endedBody:
      'यात्रा पूरी हो गई, शेयर करना बंद कर दिया गया, या लिंक अधूरा है। यात्रा अभी चल रही हो तो नया लिंक माँगें।',
    footer: 'अगला सिर्फ़ स्टेशन बताता है, आपकी सटीक जगह कभी नहीं। यात्रा खत्म होते ही लिंक बंद हो जाता है।',
    themeLabel: 'थीम',
    themeLight: 'लाइट',
    themeDark: 'डार्क',
    themeSystem: 'ऑटो',
  },
};

/**
 * @param {'en' | 'hi'} lang
 * @param {keyof typeof strings.en} key
 * @param {Record<string, string | number>} [params]
 */
export function t(lang, key, params = {}) {
  const template = strings[lang][key] ?? strings.en[key];
  return template.replace(/\{(\w+)\}/g, (_, name) =>
    name in params ? String(params[name]) : `{${name}}`,
  );
}
