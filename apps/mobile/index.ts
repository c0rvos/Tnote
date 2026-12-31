import { registerRootComponent } from "expo";
import * as Crypto from "expo-crypto";
import { useUuid } from "@tnote/core";
import App from "./App";
useUuid(Crypto.randomUUID);
registerRootComponent(App);
