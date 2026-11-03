# PRD – Souffleur d'entretien (Silvio NGOUGNI · Prim'Holstein France)

## Problème
Assistant IA qui écoute l'entretien Teams (partage audio d'onglet/écran), transcrit chaque question du recruteur après une pause et affiche en direct une réponse orale naturelle, à la 1re personne, basée sur le CV de Silvio et l'offre de stage PHF (modélisation prédictive génomique des bovins). Répond aussi aux questions techniques et hors offre.

## Choix utilisateur
Capture audio onglet/écran Teams · génération automatique après chaque question · réponse courte et naturelle (on ne doit pas deviner la lecture) · GPT 6 Luna · questions techniques incluses.

## Architecture
- Backend FastAPI : /api/transcribe (Whisper-1, fr, filtre hallucinations), /api/answer (SSE, gpt-6-luna, contexte = CV+offre+notes + échanges des 45 dernières min), /api/profile (GET/PUT/reset), /api/exchanges (GET/DELETE). Mongo : profile, exchanges.
- Frontend React : getDisplayMedia audio → AudioContext 16 kHz → détection de silence (seuil + durée de pause réglables) → WAV → transcription → réponse streamée en gros texte. Saisie manuelle pour s'entraîner, historique, éditeur CV/offre/notes.

## Implémenté (juin 2026)
- MVP complet, testé (backend 12/12, frontend OK). Fixes : line-clamp historique, contraste titre, gestion d'erreur save, limite validée, réponses techniques à la 1re personne.

## Backlog
- P1 : mode préparation (liste des questions probables + réponses à réviser), support micro en plus de l'audio Teams, Firefox (AudioWorklet).
- P2 : raccourci clavier pour régénérer/raccourcir une réponse, mode "points clés".
