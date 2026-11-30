import React, {lazy,Suspense} from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import {applyTheme,storedTheme} from "./theme.js";

// Apply the stored appearance before the first paint to avoid a flash.
applyTheme(storedTheme());

const toy=!!window.qingtuToy,note=!!window.qingtuNote;
if(toy||note){
  document.title=toy?'摸鱼玩具':'苹果便签';
  document.documentElement.classList.add('toy-document');
}
const Root=toy?lazy(()=>import('./toys/DesktopToy.jsx')):note?lazy(()=>import('./widgets/DesktopNote.jsx')):lazy(()=>import('./App.jsx').then(({App})=>({default:App})));

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Suspense fallback={null}><Root/></Suspense>
  </React.StrictMode>,
);
