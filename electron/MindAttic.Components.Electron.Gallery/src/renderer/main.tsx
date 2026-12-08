import "@mindattic/electron-react/styles.css";
import "@mindattic/electron-shell/styles.css";
import "./gallery/gallery.css";
import { kitVersion, mountApp } from "@mindattic/electron-shell";
import contract from "../../contract";
import { app } from "./app";

mountApp(app, "#root", {
  contract,
  frame: { sidebarFooter: <span className="gallery-sidebar-footer">Kit {kitVersion}</span> },
});
