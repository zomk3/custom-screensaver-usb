// "Foto-Screensaver": the settings of the USB slideshow on one page. Nothing is written until
// "Übernehmen" or "Jetzt testen"; leaving the page discards the changes. The screensaver reads
// settings.json at every start (the USB folder name: the watcher, at every check).
var
  kind = require('enyo/kind'),
  Panel = require('moonstone/Panel'),
  Scroller = require('moonstone/Scroller'),
  BodyText = require('moonstone/BodyText'),
  Item = require('moonstone/Item'),
  Input = require('moonstone/Input'),
  InputDecorator = require('moonstone/InputDecorator'),
  ToggleItem = require('moonstone/ToggleItem'),
  ExpandablePicker = require('moonstone/ExpandablePicker'),
  SimpleIntegerPicker = require('moonstone/SimpleIntegerPicker'),
  Button = require('moonstone/Button'),
  LunaService = require('enyo-webos/LunaService'),
  SettingsStore = require('./SettingsStore.js');

var APPLY = SettingsStore.assetsDir + '/apply.sh';
var LINK = '/var/lib/webosbrew/init.d/50-custom-screensaver-aerial';
var ORDERS = [{content: 'Zufällig', value: 'random'}, {content: 'Nach Dateiname', value: 'name'}];
var POSITIONS = [
  {content: 'Oben links', value: 'tl'}, {content: 'Oben Mitte', value: 'tc'}, {content: 'Oben rechts', value: 'tr'},
  {content: 'Unten links', value: 'bl'}, {content: 'Unten Mitte', value: 'bc'}, {content: 'Unten rechts', value: 'br'}
];

function get(object, key, fallback) {
  return (object && object[key] !== undefined) ? object[key] : fallback;
}

function copy(object, changes) {
  var out = {}, key;
  for (key in object) { out[key] = object[key]; }
  for (key in changes) { out[key] = changes[key]; }
  return out;
}

// A folder name the watcher can read back from the JSON; empty = the default
function folderName(text) {
  var name = String(text || '').replace(/[\/\\"\u0000-\u001f]/g, '').trim();
  return (name && name !== '.' && name !== '..') ? name : 'ScrSaver';
}

function number(name, label, min, max, step) {
  return {kind: Item, components: [
    {content: label},
    {kind: SimpleIntegerPicker, name: name, min: min, max: max, step: step, unit: ''}
  ]};
}

module.exports = kind({
  name: 'PhotoPanel',
  kind: Panel,
  title: 'Foto-Screensaver',
  headerType: 'small',
  settings: null,

  components: [
    {kind: Scroller, fit: true, components: [
      {style: 'margin-left: 7%; width: 78%;', components: [
        {content: 'Ordnername auf dem USB-Stick', style: 'margin: 0 0 6px 12px;'},
        {kind: InputDecorator, style: 'margin: 0 0 16px 12px;', components: [
          {kind: Input, name: 'folder', placeholder: 'ScrSaver'}
        ]},
        number('seconds', 'Sekunden pro Bild', 5, 600, 5),
        {kind: ExpandablePicker, name: 'order', content: 'Reihenfolge', components: ORDERS},
        {kind: ToggleItem, name: 'clock', content: 'Uhr und Datum anzeigen'},
        {kind: ExpandablePicker, name: 'position', content: 'Position der Uhr', components: POSITIONS},
        {kind: ToggleItem, name: 'dim', content: 'Dimming'},
        number('dimAfter', 'Dimmen nach, Minuten', 1, 120, 1),
        number('dimTo', 'Dimmen auf, % der Helligkeit', 0, 90, 5),
        {kind: ToggleItem, name: 'kenBurns', content: 'Ken-Burns (langsamer Zoom bei Bildern)'},
        {style: 'margin: 24px 0;', components: [
          {kind: Button, content: 'Übernehmen', ontap: 'apply'},
          {kind: Button, content: 'Jetzt testen', ontap: 'test'}
        ]},
        {kind: BodyText, name: 'result', allowHtml: false, content: ''}
      ]}
    ]},
    {kind: LunaService, name: 'exec', service: 'luna://org.webosbrew.hbchannel.service', method: 'exec', onResponse: 'done', onError: 'done'}
  ],

  create: function () {
    var s, osd, protection;
    this.inherited(arguments);
    s = this.settings = this.settings || {};
    osd = s.osd || {};
    protection = s.protection || {};
    this.$.folder.set('value', get(s, 'usbFolder', 'ScrSaver'));
    this.$.seconds.set('value', get(s, 'imageSeconds', 30));
    this.select(this.$.order, ORDERS, get(s, 'usbOrder', 'random'));
    this.$.clock.set('checked', !!get(osd, 'clock', true));
    this.select(this.$.position, POSITIONS, get(osd, 'clockAnchor', 'br'));
    this.$.dim.set('checked', !!get(protection, 'dimOn', false));
    this.$.dimAfter.set('value', get(protection, 'dimAfter', 10));
    this.$.dimTo.set('value', get(protection, 'dimTo', 20));
    this.$.kenBurns.set('checked', !!s.kenBurns);
  },

  select: function (picker, options, value) {
    var controls = picker.getCheckboxControls ? picker.getCheckboxControls() : picker.getClientControls(), i;
    for (i = 0; i < options.length; i++) {
      if (options[i].value === value && controls[i]) { picker.set('selected', controls[i]); }
    }
  },

  // Writes the page into the settings object shared with the rest of the app
  collect: function () {
    var s = this.settings, order = this.$.order.get('selected'), position = this.$.position.get('selected'),
      clock = !!this.$.clock.get('checked');
    s.usbFolder = folderName(this.$.folder.get('value'));
    this.$.folder.set('value', s.usbFolder);
    s.imageSeconds = this.$.seconds.get('value');
    if (order) { s.usbOrder = order.value; }
    s.osd = copy(s.osd, {clock: clock, date: clock});
    if (position) { s.osd.clockAnchor = position.value; }
    s.protection = copy(s.protection, {
      dimOn: !!this.$.dim.get('checked'), dimAfter: this.$.dimAfter.get('value'), dimTo: this.$.dimTo.get('value')
    });
    s.kenBurns = !!this.$.kenBurns.get('checked');
  },

  run: function (then, message) {
    var self = this;
    this.collect();
    this.success = message;
    this.$.result.set('content', 'Bitte warten …');
    SettingsStore.save(this.settings, function (command) {
      self.$.exec.send({command: command + ' && ' + then});
    });
  },

  apply: function () {
    this.run('mkdir -p /var/lib/webosbrew/init.d && ln -sf ' + APPLY + ' ' + LINK + ' && ' + APPLY,
      'Übernommen. Der Screensaver ist aktiv.');
  },

  test: function () {
    this.run('if [ "$(' + APPLY + ' status)" != applied ]; then echo "Zuerst Übernehmen drücken." >&2; false; else ' +
      "luna-send -n 1 -f 'luna://com.webos.service.tvpower/power/turnOnScreenSaver' '{}' | grep -q '\"returnValue\": *true'; fi",
      'Start angefordert.');
  },

  done: function (sender, evt) {
    var error = evt && String(evt.stderrString || evt.errorText || '').trim();
    if (this.destroyed) { return; }
    this.$.result.set('content', (evt && evt.returnValue) ? this.success : 'Fehlgeschlagen. ' + (error || ''));
  }
});
