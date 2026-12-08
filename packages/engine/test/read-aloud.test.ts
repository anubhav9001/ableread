import { describe, expect, it } from 'vitest';
import { NarrationTimeline, READ_EVERYTHING, isSkipped, parseGoTo, spokenTime, type NarrationClip } from '../src/index.js';
import { parseSmil } from '../src/smil.js';
import { xmldomPlatform } from '../src/platform/xmldom.js';

const clip = (index: number, seconds: number | undefined, kind?: NarrationClip['kind']): NarrationClip => ({
  index,
  ...(kind ? { kind } : {}),
  ...(seconds === undefined ? {} : { audio: { src: 'a.mp3', begin: index * 10, end: index * 10 + seconds } }),
});

const SKIP_ALL = { pageNumbers: false, notes: false, sidebars: false };

describe('skippable parts in SMIL', () => {
  it('reads DAISY 3 customTest, DAISY 2.02 system-required and EPUB epub:type', () => {
    const doc = xmldomPlatform.parseXml(`<?xml version="1.0"?>
<smil xmlns="http://www.w3.org/2001/SMIL20/" xmlns:epub="http://www.idpf.org/2007/ops"><body><seq>
  <par id="p1"><text src="b.xml#t1"/><audio src="a.mp3" clipBegin="0s" clipEnd="2s"/></par>
  <par id="p2" customTest="pagenum"><text src="b.xml#t2"/><audio src="a.mp3" clipBegin="2s" clipEnd="3s"/></par>
  <seq id="n1" customTest="note">
    <par id="p3"><text src="b.xml#t3"/><audio src="a.mp3" clipBegin="3s" clipEnd="5s"/></par>
    <par id="p4"><text src="b.xml#t4"/><audio src="a.mp3" clipBegin="5s" clipEnd="6s"/></par>
  </seq>
  <par id="p5" system-required="sidebar-on"><text src="b.xml#t5"/><audio src="a.mp3" clipBegin="6s" clipEnd="7s"/></par>
  <par id="p6" epub:type="noteref"><text src="b.xml#t6"/><audio src="a.mp3" clipBegin="7s" clipEnd="8s"/></par>
  <par id="p7" system-required="prodnote-on"><text src="b.xml#t7"/><audio src="a.mp3" clipBegin="8s" clipEnd="9s"/></par>
</seq></body></smil>`);
    const clips = parseSmil(doc as unknown as Document, 'x.smil', 0);
    expect(clips.map((c) => c.kind)).toEqual([undefined, 'page', 'note', 'note', 'sidebar', 'noteref', 'prodnote']);
  });

  it('says which kinds each choice leaves out', () => {
    expect(isSkipped(undefined, SKIP_ALL)).toBe(false);
    expect(isSkipped('page', READ_EVERYTHING)).toBe(false);
    expect(isSkipped('page', { ...READ_EVERYTHING, pageNumbers: false })).toBe(true);
    expect(isSkipped('linenum', { ...READ_EVERYTHING, pageNumbers: false })).toBe(true);
    expect(isSkipped('noteref', { ...READ_EVERYTHING, notes: false })).toBe(true);
    expect(isSkipped('prodnote', { ...READ_EVERYTHING, sidebars: false })).toBe(true);
    expect(isSkipped('note', { ...READ_EVERYTHING, sidebars: false })).toBe(false);
  });
});

describe('timeline with skipping and times', () => {
  const timeline = new NarrationTimeline([clip(0, 5), clip(1, 1, 'page'), clip(2, undefined), clip(3, 4, 'note'), clip(4, 6)]);

  it('steps over skipped clips both ways', () => {
    expect(timeline.nextAudible(0)).toBe(1);
    expect(timeline.nextAudible(0, 1, SKIP_ALL)).toBe(4);
    expect(timeline.nextAudible(4, -1, SKIP_ALL)).toBe(0);
    expect(timeline.nextAudible(4, 1, SKIP_ALL)).toBeUndefined();
  });

  it('finds the clip and offset for a time', () => {
    expect(timeline.duration).toBe(16);
    expect(timeline.positionAt(0)).toEqual({ index: 0, offset: 0 });
    expect(timeline.positionAt(5.5)).toEqual({ index: 1, offset: 0.5 });
    expect(timeline.positionAt(8)).toEqual({ index: 3, offset: 2 });
    expect(timeline.positionAt(99)).toEqual({ index: 4, offset: 6 });
    expect(new NarrationTimeline([clip(0, undefined)]).positionAt(3)).toBeUndefined();
  });
});

describe('go to a time or percentage', () => {
  it('reads percentages', () => {
    expect(parseGoTo('50')).toEqual({ percent: 50 });
    expect(parseGoTo(' 12.5 % ')).toEqual({ percent: 12.5 });
    expect(parseGoTo('7,5 percent')).toEqual({ percent: 7.5 });
    expect(parseGoTo('101')).toBeUndefined();
  });

  it('reads times', () => {
    expect(parseGoTo('12:30')).toEqual({ seconds: 750 });
    expect(parseGoTo('1:02:03')).toEqual({ seconds: 3723 });
    expect(parseGoTo('90:00')).toEqual({ seconds: 5400 });
    expect(parseGoTo('1:60:00')).toBeUndefined();
    expect(parseGoTo('5:75')).toBeUndefined();
    expect(parseGoTo('soon')).toBeUndefined();
    expect(parseGoTo('')).toBeUndefined();
  });

  it('speaks times', () => {
    expect(spokenTime(0)).toBe('0 seconds');
    expect(spokenTime(61)).toBe('1 minute 1 second');
    expect(spokenTime(3725.9)).toBe('1 hour 2 minutes 5 seconds');
    expect(spokenTime(7200)).toBe('2 hours');
  });
});
