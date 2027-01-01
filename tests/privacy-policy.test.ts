import {test} from 'node:test';import assert from 'node:assert/strict';import {feedRequest,assertAuthenticatedResponse,safeCustomCss,stripUrlUserinfo,safeFeedUrl} from '../src/app/domain/privacy-policy.ts';
test('private feeds never send authorization to public relay or cleartext/userinfo routes',()=>{
 assert.throws(()=>feedRequest('http://feed.example/rss','','ana:secreto',false));
 assert.throws(()=>feedRequest('https://ana:secreto@feed.example/rss','','',false));
 assert.throws(()=>feedRequest('https://feed.example/rss','https://relay.example/?u={url}','ana:secreto',false));
 assert.throws(()=>feedRequest('https://feed.example/rss','','noclon',false));
 assert.throws(()=>feedRequest('https://feed.example/rss','','ana:se\ncreto',true));
 const direct=feedRequest('https://feed.example/rss','https://relay.example/?u={url}','María:contraseña',true);
 assert.equal(direct.target,'https://feed.example/rss');assert.equal(direct.disableRedirects,true);
 assert.equal(Buffer.from(direct.headers.Authorization.slice(6),'base64').toString('utf8'),'María:contraseña');
 assert.throws(()=>assertAuthenticatedResponse(direct,302,'https://feed.example/rss'));
 assert.throws(()=>assertAuthenticatedResponse(direct,200,'https://other.example/rss'));
 assert.doesNotThrow(()=>assertAuthenticatedResponse(direct,200,'https://feed.example/rss'));
 const pub=feedRequest('https://feed.example/rss','https://relay.example/?u={url}','',false);
 assert.equal(new URL(pub.target).origin,'https://relay.example');assert.equal(pub.headers.Authorization,undefined);
 assert.equal(stripUrlUserinfo('https://a:b@feed.example/rss'),'https://feed.example/rss');
});
test('CSS preserves local editorial styling but rejects network/resource bypasses',()=>{
 for(const css of ['@import "https://remote.example/x.css";','.a{background:url(https://remote.example/a)}','.a{background:u/**/rl(https://remote.example/a)}','.a{background:u\\72l(https://remote.example/a)}','@\\69mport "https://remote.example/x"','.a{background:image-set("https://remote.example/a" 1x)}','.a{background:-webkit-image-set("https://remote.example/a" 1x)}','.a{background:src("https://remote.example")}', '.a { background: image("https://remote.example/a") }','/* unclosed'])assert.equal(safeCustomCss(css),null,css);
 assert.equal(safeCustomCss('.fn-prose p { margin: 1em; color: var(--fn-primary); }'),'.fn-prose p { margin: 1em; color: var(--fn-primary); }');
 assert.equal(safeCustomCss('/* note */ @media (max-width: 500px) { .a { display: grid; } }'),'@media (max-width: 500px) { .a { display: grid; } }');
});
