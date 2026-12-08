import "@mindattic/electron-react/styles.css";
import "@mindattic/electron-shell/styles.css";
import "./gallery/gallery.css";
import { mountApp } from "@mindattic/electron-shell";
import contract from "../../contract";
import { app } from "./app";

mountApp(app, "#root", { contract });
