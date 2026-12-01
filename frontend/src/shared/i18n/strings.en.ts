/**
 * English strings. The key list here is the contract: strings.hi.ts must have every key
 * (the compiler enforces it). Placeholders use {name} and are filled by translate().
 */
export const en = {
  'app.name': 'Agla',
  'app.tagline': "Sleep. We'll wake you one stop early.",
  'lang.switch': 'हिंदी',
  'lang.switchA11y': 'Switch to Hindi',

  'update.title': 'Update required',
  'update.body':
    'This version of Agla is too old. Update from the Play Store to keep your alarms working.',
  'update.cta': 'Open Play Store',
  'update.openFailed': 'Could not open the Play Store',

  'common.retry': 'Retry',
  'common.loading': 'Loading',
  'common.error': 'Something went wrong',
  'common.done': 'Done',
  'common.cancel': 'Cancel',

  'welcome.skipA11y': 'Skip the introduction',
  'welcome.skip': 'Skip',
  'welcome.goTo': 'Go to slide {n}',
  'welcome.back': 'Back',
  'welcome.next': 'Next',
  'welcome.showMe': 'Show me around',
  'welcome.1.eyebrow': 'Welcome to Agla',
  'welcome.1.title': 'Never miss your metro stop',
  'welcome.1.body': "Sleep, scroll or read. We'll wake you one stop before yours.",
  'welcome.2.eyebrow': 'Step 1',
  'welcome.2.title': 'Tap your stop on the map',
  'welcome.2.body':
    'Every Delhi NCR line: Metro, Rapid Metro, Aqua Line, Namo Bharat and Meerut Metro.',
  'welcome.3.eyebrow': 'Step 2',
  'welcome.3.title': 'Works underground',
  'welcome.3.body': 'No signal? Your phone counts the stops, so the alarm still rings on time.',
  'welcome.4.eyebrow': 'Step 3',
  'welcome.4.title': 'Let them know where you are',
  'welcome.4.body': 'Share a link. Whoever is waiting sees your station until you arrive.',

  'tour.skip': 'Skip',
  'tour.notNow': 'Not now',
  'tour.next': 'Next',
  'tour.done': 'Done',
  'tour.stepOf': 'Step {n} of {total}',
  'tour.previousA11y': 'Previous tip',
  'tour.nextA11y': '{title}. Next tip',
  'tour.whatsNew.title': 'New: a quick tour',
  'tour.whatsNew.body':
    'Take 30 seconds to see where everything lives. Replay it anytime from Settings.',
  'tour.whatsNew.cta': 'Show me around',
  'tour.home.map.title': 'Your metro map',
  'tour.home.map.body': 'Your train is the dark marker. Tap the station where you want to get off.',
  'tour.home.search.title': 'Or search a station',
  'tour.home.search.body': 'Type a name in English or Hindi.',
  'tour.home.lang.title': 'English or Hindi',
  'tour.home.lang.body': 'This button switches the whole app, on every screen.',
  'tour.home.cta': "Let's go",
  'tour.trip.status.title': 'Where you are',
  'tour.trip.status.body':
    'Works underground too. "Estimated" means no signal, so we are counting stops.',
  'tour.trip.alarm.title': 'Your alarm',
  'tour.trip.alarm.body': 'It rings one stop early, even over videos and in your earphones.',
  'tour.trip.share.title': 'Share your trip',
  'tour.trip.share.body':
    'Send a link to whoever is waiting. They see your station, no app needed.',

  'pack.errorTitle': 'Could not load metro map',
  'pack.errorBody': 'The Delhi NCR station pack could not be verified. Try loading again.',

  'map.zoomIn': 'Zoom in',
  'map.zoomOut': 'Zoom out',
  'map.reset': 'Reset map view',
  'map.locate': 'Detect nearest metro station',
  'map.from': 'From',
  'map.to': 'To',
  'map.alarmDot': 'Alarm',

  'home.pickOrigin': 'Pick boarding stop',
  'home.pickDestination': 'Pick destination',
  'home.searchPrompt': 'Search station (EN / हिंदी)',
  'home.tapPrompt': 'Tap a station on the map or search above',
  'home.fromPrefix': 'From',
  'home.toPrefix': 'To',

  'search.title': 'Choose station',
  'search.tabFrom': 'From',
  'search.tabTo': 'To',
  'search.label': 'Station or line name',
  'search.placeholder': 'e.g. Hauz Khas or हौज़ खास',
  'search.noResults': 'No matching stations found',

  'trip.toStation': 'To {station}',
  'trip.fromStation': 'From {station}',
  'trip.swapA11y': 'Swap origin and destination',
  'trip.summaryLine': 'Arrive {time} · {mins} min · {stops} stops',
  'trip.error.noRoute': 'No rail route connects these stations',
  'trip.error.sameStation': 'Pick a destination different from where you start',
  'trip.error.invalidStation': 'Pick a valid start and destination station',
  'trip.alarmEarlyChip': 'Alarm 1 stop early: {station} ({time})',
  'trip.sameTicketCount': '{n} transfer (same ticket)',
  'trip.separateTicketCount': '{n} transfer (separate ticket)',
  'trip.start': 'Start trip',
  'trip.estimatedStatus': 'Now (timetable estimate)',
  'trip.liveGpsStatus': 'Live (GPS)',
  'trip.nextStop': 'Next: {station}',
  'trip.arriveLabel': 'Arrive {time}',
  'trip.minLeft': '{mins} min left',
  'trip.alarmLabel': 'Wake-up alarm',
  'trip.keepOpen': 'Keep Agla open on screen until you arrive, so the alarm can ring.',
  'trip.end': 'End trip',
  'trip.arrivedTitle': 'You reached {station}',
  'trip.newTrip': 'Plan another trip',

  'alarm.wakeUp': 'Wake up!',
  'alarm.nextIs': '{station} is next',
  'alarm.nowAt': 'One stop early · now at {station}',
  'alarm.ack': "I'm awake",

  'location.explainerTitle': 'Detect your metro station',
  'location.explainerBody':
    'Agla uses your GPS to find your nearest boarding station and track elevated stops live without guessing.',
  'location.explainerPrivacy':
    'Your location stays on your phone and is never logged or uploaded. Underground stretches automatically switch to stop counting and timetable backup.',
  'location.allowCta': 'Use my location',
  'location.matchedToast': 'Nearest station: {station}',
  'location.notFoundToast': 'No Delhi NCR station within 1.5 km',
  'location.deniedToast': 'Location permission is off. Pick your station on the map or search.',
  'location.errorToast': 'Could not read GPS right now',
} as const;

export type StringKey = keyof typeof en;
