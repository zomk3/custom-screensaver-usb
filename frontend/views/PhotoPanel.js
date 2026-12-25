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
  SettingsStore = require('./SettingsStore.js'),
  I18n = require('./I18n.js');

var APPLY = SettingsStore.assetsDir + '/apply.sh';
var LINK = '/var/lib/webosbrew/init.d/50-custom-screensaver-aerial';
var ORDERS = [{key: 'photoRandom', value: 'random'}, {key: 'photoByName', value: 'name'}];
var POSITIONS = ['tl', 'tc', 'tr', 'bl', 'bc', 'br'].map(function (v) {
  return {key: 'osdPos' + v.charAt(0).toUpperCase() + v.charAt(1), value: v};
});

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

function number(name, key, min, max, step) {
  return {kind: Item, components: [
    {name: name + 'Label', i18n: key},
    {kind: SimpleIntegerPicker, name: name, min: min, max: max, step: step, unit: ''}
  ]};
}

module.exports = kind({
  name: 'PhotoPanel',
  kind: Panel,
  title: '',
  headerType: 'small',
  settings: null,

  components: [
    {kind: Scroller, fit: true, components: [
      {style: 'margin-left: 7%; width: 78%;', components: [
        {name: 'folderLabel', i18n: 'photoFolder', style: 'margin: 0 0 6px 12px;'},
        {kind: InputDecorator, style: 'margin: 0 0 16px 12px;', components: [
          {kind: Input, name: 'folder', placeholder: 'ScrSaver'}
        ]},
        number('seconds', 'photoSeconds', 5, 600, 5),
        {kind: ExpandablePicker, name: 'order', i18n: 'photoOrder', components: ORDERS},
        {kind: ToggleItem, name: 'clock', i18n: 'photoClock'},
        {kind: ExpandablePicker, name: 'position', i18n: 'photoClockPos', components: POSITIONS},
        {kind: ToggleItem, name: 'dim', i18n: 'protDimOn'},
        number('dimAfter', 'protDimAfter', 1, 120, 1),
        number('dimTo', 'protDimTo', 0, 90, 5),
        {kind: ToggleItem, name: 'kenBurns', i18n: 'photoKenBurns'},
        {style: 'margin: 24px 0;', components: [
          {kind: Button, name: 'applyButton', i18n: 'photoApply', style: 'max-width: none;', ontap: 'apply'},
          {kind: Button, name: 'testButton', i18n: 'photoTest', style: 'max-width: none;', ontap: 'test'}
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
    this.set('title', I18n.t('photoTitle'));
    I18n.apply(this);
    this.label(this.$.order, ORDERS);
    this.label(this.$.position, POSITIONS);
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

  items: function (picker) {
    return picker.getCheckboxControls ? picker.getCheckboxControls() : picker.getClientControls();
  },

  label: function (picker, options) {
    var controls = this.items(picker), i;
    for (i = 0; i < options.length; i++) {
      if (controls[i]) { controls[i].set('content', I18n.t(options[i].key)); }
    }
  },

  select: function (picker, options, value) {
    var controls = this.items(picker), i;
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
    this.$.result.set('content', I18n.t('processing'));
    SettingsStore.save(this.settings, function (command) {
      self.$.exec.send({command: command + ' && ' + then});
    });
  },

  apply: function () {
    this.run('mkdir -p /var/lib/webosbrew/init.d && ln -sf ' + APPLY + ' ' + LINK + ' && ' + APPLY,
      I18n.t('photoApplied'));
  },

  test: function () {
    this.run('if [ "$(' + APPLY + ' status)" != applied ]; then echo not-applied >&2; false; else ' +
      "luna-send -n 1 -f 'luna://com.webos.service.tvpower/power/turnOnScreenSaver' '{}' | grep -q '\"returnValue\": *true'; fi",
      I18n.t('photoRequested'));
  },

  done: function (sender, evt) {
    var error = evt && String(evt.stderrString || evt.errorText || '').trim();
    if (this.destroyed) { return; }
    if (error && error.indexOf('not-applied') >= 0) {
      this.$.result.set('content', I18n.t('photoApplyFirst'));
      return;
    }
    this.$.result.set('content', (evt && evt.returnValue) ? this.success : I18n.t('failed') + ' ' + (error || ''));
  }
});
