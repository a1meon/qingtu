import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeNote,cleanText,noteDate,MAX_TODOS,MAX_TEXT} from '../src/widgets/apple-note-store.js';
import catalog from '../desktop/widget-catalog.json' with {type:'json'};

test('苹果便签 keeps only valid, unique, trimmed todos', () => {
 const items=[{id:'a',text:'  给猫咪换水 ',done:true},{id:'a',text:'重复'},{id:'b',text:''},{text:'没有 id'},
  ...Array.from({length:10},(_,i)=>({id:'x'+i,text:'事'+i}))];
 const note=normalizeNote({open:true,items});
 assert.equal(note.open,true);
 assert.equal(note.items.length,11);
 assert.ok(MAX_TODOS>=100);
 assert.deepEqual(note.items[0],{id:'a',text:'给猫咪换水',done:true});
 assert.equal(note.items[1].done,false);
 assert.deepEqual(normalizeNote(null),{open:false,items:[]});
 assert.equal(cleanText('一二三四五六七八九十一二三四五六').length,MAX_TEXT);
});

test('苹果便签 shows the date like 11月30日 and is listed as a desktop tool', () => {
 assert.equal(noteDate(new Date(2026,10,30)),'11月30日');
 assert.deepEqual(catalog,[{id:'apple-note',name:'苹果便签'}]);
});
