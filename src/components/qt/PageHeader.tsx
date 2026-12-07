// Quiet Type: each page opens like a page of the website: a small numbered
// label, then a thin heading with one word in italic serif, in the page's accent.
import React from "react";
import { useTranslation } from "react-i18next";

const PageHeader: React.FC<{ section: string }> = ({ section }) => {
  const { t } = useTranslation();
  const lead = t(`pageHeads.${section}.lead`, { defaultValue: "" });
  if (!lead) return null;
  return (
    <header className="qt-page-head">
      <h1>
        {lead} <em>{t(`pageHeads.${section}.accent`)}</em>
      </h1>
    </header>
  );
};

export default PageHeader;
