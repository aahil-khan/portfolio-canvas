import { LAB_FROM_DESK, LAB_FROM_KEY } from './session.ts'

/**
 * The door's names and its boot script (plan PR 16): plain strings, kept apart from
 * `lib/canvas/door.ts`, so server components can render them: the root layout, the canvas page and
 * the Lab window. The door itself, which runs in the browser, is `door.ts`.
 */

export const DOOR_NAME = 'lab-door'

/** Marks the links in the Lab window that go through the door. */
export const DOOR_LINK = 'data-door-link'
/** Marks the Lab window's body, so its card can be found on the canvas. */
export const DOOR_WINDOW = 'data-door-window'
/** The surface the window becomes. One per canvas page, rendered by the server. */
export const DOOR_VEIL = 'data-door-veil'

export const OPT_IN_ID = 'door-vt'
export const OPT_IN_CSS = '@view-transition{navigation:auto}'

/**
 * Where the boot script leaves the arriving page's cross-document transition (its `finished`), so
 * the canvas can wait for the crossfade to end before it shrinks the surface: a same-document
 * transition started while a navigation's is still running is skipped.
 */
export const REVEAL = '__doorReveal'

/**
 * How long the surface may cover a canvas that is still restoring before it simply lifts. The desk
 * is ready well inside this; it is only there so a desk that never gets ready (a script error, or a
 * phone's desk-only page, which the boot also skips by `data-mobile`) is never left covered.
 */
const BACK_GIVE_UP = 6000

/**
 * The door's boot script, in the root layout's `<head>` after the theme and mobile ones, so it runs
 * before first paint on every page and does nothing unless `lab.from` is `desk`.
 *
 * A cross-document view transition runs only when both documents opt in, and the new one must
 * have opted in by its first frame. So the at-rule is injected only for a navigation through the
 * door, and no other navigation animates:
 *   - on a Lab page: `data-from="desk"` (Back to the desk shows), and, arriving from `/canvas`,
 *     the opt-in and `data-door="in"`;
 *   - on `/canvas`, arriving from a Lab page: the opt-in and `data-door="back"` (the surface covers
 *     the desk until it is restored, or for `BACK_GIVE_UP` at most). Not on a phone's desk-only page.
 */
export const doorBootScript = `(function(){try{
var h=document.documentElement,at=location.pathname,lab=/^\\/lab(\\/|$)/,vt='startViewTransition' in document;
if(sessionStorage.getItem('${LAB_FROM_KEY}')!=='${LAB_FROM_DESK}')return;
var from='';try{var u=new URL(document.referrer);if(u.origin===location.origin)from=u.pathname}catch(e){}
function optIn(){var s=document.createElement('style');s.id='${OPT_IN_ID}';s.textContent='${OPT_IN_CSS}';document.head.appendChild(s);addEventListener('pagereveal',function(e){if(e.viewTransition)window.${REVEAL}=e.viewTransition.finished},{once:true})}
if(lab.test(at)){h.setAttribute('data-from','desk');if(from==='/canvas'&&vt){optIn();h.setAttribute('data-door','in')}}
else if(at==='/canvas'&&!h.dataset.mobile&&lab.test(from)&&vt){optIn();h.setAttribute('data-door','back');
setTimeout(function(){if(h.getAttribute('data-door')==='back'&&!h.hasAttribute('data-door-vt'))h.removeAttribute('data-door')},${BACK_GIVE_UP})}
}catch(e){}})()`
