import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearReportSessionCache, loadReportResource, peekReportResource, reportSessionScope, subscribeReportCache, updateReportResource } from './reportSessionCache.ts';

const storage = new Map();
globalThis.localStorage = {
 getItem: key => storage.get(key) ?? null,
 setItem: (key, value) => storage.set(key, value),
 removeItem: key => storage.delete(key),
};
function signIn(token='one') {
 localStorage.setItem('jwt',token);
 localStorage.setItem('role','admin');
 localStorage.setItem('login',token);
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('initial report fetch is shared across visits; months and report types are independent', async () => {
 signIn(); clearReportSessionCache();
 let monthly = 0, attendance = 0;
 const loadMonthly = async force => ({ count: ++monthly, force });
 const loadAttendance = async force => ({ count: ++attendance, force });
 const december = 'monthly:admin:2026-12';
 const first = loadReportResource(december,loadMonthly);
 assert.equal(peekReportResource(december).loading,true);
 assert.equal(loadReportResource(december,loadMonthly),first);
 assert.deepEqual(await first,{count:1,force:false});
 const saved = peekReportResource(december);
 assert.ok(saved.syncedAt);
 assert.deepEqual(await loadReportResource(december,loadMonthly),{count:1,force:false});
 assert.equal(peekReportResource(december),saved);
 await loadReportResource('monthly:admin:2026-11',loadMonthly);
 await loadReportResource('attendance:2026-12',loadAttendance);
 assert.equal(monthly,2);
 assert.equal(attendance,1);
 assert.deepEqual(await loadReportResource(december,loadMonthly),{count:1,force:false});
 assert.deepEqual(await loadReportResource(december,loadMonthly,true),{count:3,force:true});
 assert.equal(attendance,1);
});

test('sync preserves visible data, updates subscribers, and retains the last success on failure', async () => {
 signIn(); clearReportSessionCache();
 const key = 'attendance:2026-12';
 await loadReportResource(key,async()=>['old snapshot']);
 const before = peekReportResource(key);
 let release;
 let changes = 0;
 const unsubscribe = subscribeReportCache(()=>changes++);
 const pending=loadReportResource(key,()=>new Promise(resolve=>release=resolve),true);
 await tick();
 assert.deepEqual(peekReportResource(key).value,['old snapshot']);
 assert.equal(peekReportResource(key).loading,true);
 release(['new snapshot']);
 await pending;
 assert.deepEqual(peekReportResource(key).value,['new snapshot']);
 assert.equal(peekReportResource(key).loading,false);
 assert.ok(peekReportResource(key).syncedAt>=before.syncedAt);
 const after = peekReportResource(key);
 await assert.rejects(loadReportResource(key,async()=>{throw new Error('Offline')},true),/Offline/);
 assert.deepEqual(peekReportResource(key).value,after.value);
 assert.equal(peekReportResource(key).syncedAt,after.syncedAt);
 assert.equal(peekReportResource(key).error,'Offline');
 assert.ok(changes>=4);
 unsubscribe();
});

test('account changes and logout invalidate snapshots and late responses; confirmed payments stay cached for the owner', async () => {
 signIn(); clearReportSessionCache();
 const key='monthly:admin:2026-12';
 await loadReportResource(key,async()=>({paid:[]}));
 const session=reportSessionScope();
 updateReportResource(key,session,value=>({...value,paid:[42]}));
 assert.deepEqual((await loadReportResource(key,async()=>{throw new Error('should not reload')})).paid,[42]);
 let release;
 const old = loadReportResource(key,()=>new Promise(resolve=>release=resolve),true);
 await tick();
 signIn('two');
 assert.equal(peekReportResource(key).value,undefined);
 await loadReportResource(key,async()=>({paid:[99]}));
 release({paid:[42,55]});
 await old;
 assert.deepEqual(peekReportResource(key).value.paid,[99]);
 updateReportResource(key,session,value=>({...value,paid:[42]}));
 assert.deepEqual(peekReportResource(key).value.paid,[99]);
 localStorage.removeItem('jwt');
 clearReportSessionCache();
 assert.equal(peekReportResource(key).value,undefined);
 await assert.rejects(loadReportResource(key,async()=>null),/Sign in/);
});
