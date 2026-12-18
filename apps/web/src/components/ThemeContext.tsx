"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import {
  getAppThemeById,
  getPieceStyleById,
  getThemeById,
  type AppThemeDef,
  type AppThemeId,
  type BoardThemeDef,
  type BoardThemeId,
  type PieceStyleId,
  type SoundPackId,
} from "@/lib/themes";

interface ThemeCtxValue {
  appThemeId: AppThemeId;
  appTheme: AppThemeDef;
  themeId: BoardThemeId;
  pieceStyleId: PieceStyleId;
  soundPack: SoundPackId;
  theme: BoardThemeDef;
  pieceFilter: string;
  setAppThemeId: (id: AppThemeId) => void;
  setThemeId: (id: BoardThemeId) => void;
  setPieceStyleId: (id: PieceStyleId) => void;
  setSoundPack: (id: SoundPackId) => void;
  applyThemePreset: (id: BoardThemeId) => void;
  applyAppThemePreset: (id: AppThemeId) => void;
}

const ThemeCtx = createContext<ThemeCtxValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [appThemeId, setAppThemeId] = useState<AppThemeId>("dark");
  const [themeId, setThemeId] = useState<BoardThemeId>("dhoni");
  const [pieceStyleId, setPieceStyleId] = useState<PieceStyleId>("gold_onyx");
  const [soundPack, setSoundPack] = useState<SoundPackId>("cricket");

  useEffect(() => {
    const savedApp = localStorage.getItem("chess7_app_theme") as AppThemeId | null;
    const savedTheme = localStorage.getItem("chess7_theme") as BoardThemeId | null;
    const savedPiece = localStorage.getItem("chess7_piece") as PieceStyleId | null;
    const savedSound = localStorage.getItem("chess7_sound") as SoundPackId | null;
    if (savedApp) setAppThemeId(savedApp);
    if (savedTheme) setThemeId(savedTheme);
    if (savedPiece) setPieceStyleId(savedPiece);
    if (savedSound) setSoundPack(savedSound);
  }, []);

  const updateAppTheme = (id: AppThemeId) => {
    setAppThemeId(id);
    localStorage.setItem("chess7_app_theme", id);
  };
  const updateTheme = (id: BoardThemeId) => {
    setThemeId(id);
    localStorage.setItem("chess7_theme", id);
  };
  const updatePiece = (id: PieceStyleId) => {
    setPieceStyleId(id);
    localStorage.setItem("chess7_piece", id);
  };
  const updateSound = (id: SoundPackId) => {
    setSoundPack(id);
    localStorage.setItem("chess7_sound", id);
  };

  const applyThemePreset = (id: BoardThemeId) => {
    const def = getThemeById(id);
    updateTheme(def.id);
    updatePiece(def.defaultPieceStyle);
    updateSound(def.defaultSound);
  };

  const applyAppThemePreset = (id: AppThemeId) => {
    const def = getAppThemeById(id);
    updateAppTheme(def.id);
    updateTheme(def.defaultBoardTheme);
    updatePiece(def.defaultPieceStyle);
    updateSound(def.defaultSound);
  };

  const appTheme = getAppThemeById(appThemeId);
  const theme = getThemeById(themeId);
  const pieceFilter = getPieceStyleById(pieceStyleId).filterCss;

  return (
    <ThemeCtx.Provider
      value={{
        appThemeId,
        appTheme,
        themeId,
        pieceStyleId,
        soundPack,
        theme,
        pieceFilter,
        setAppThemeId: updateAppTheme,
        setThemeId: updateTheme,
        setPieceStyleId: updatePiece,
        setSoundPack: updateSound,
        applyThemePreset,
        applyAppThemePreset,
      }}
    >
      {children}
    </ThemeCtx.Provider>
  );
}

export function useChess7Theme() {
  const ctx = useContext(ThemeCtx);
  if (!ctx) throw new Error("useChess7Theme must be used inside ThemeProvider");
  return ctx;
}
