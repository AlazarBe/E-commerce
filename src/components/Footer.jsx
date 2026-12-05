import { useContext } from "react";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import { formatStoreAddress } from "../utils/storeSettingsUtils";

function Footer() {
  const { settings } = useContext(StoreSettingsContext);
  const address = formatStoreAddress(settings);

  return (
    <footer className="site-chrome border-t border-slate-200 bg-white px-5 py-8 text-center text-sm text-slate-600">
      <p className="mb-1 font-bold text-slate-950">
        {settings.storeName || "My Store"}
      </p>
      {settings.storeDescription && (
        <p className="mb-1.5">{settings.storeDescription}</p>
      )}
      <p className="text-xs text-slate-500">
        {[address, settings.storeEmail, settings.storePhone].filter(Boolean).join(" · ")}
      </p>
    </footer>
  );
}

export default Footer;
