# Rapport des corrections de la réunion AutoZen

Date : 26 décembre 2026

## Audit du dépôt

- Application Next.js 16 avec App Router, React 19 et des espaces gérant, secrétariat, moniteur, élève et parent.
- Les API de l'application utilisent actuellement des services de démonstration locaux. Le dépôt ne contient pas de backend distant ni de schéma de base de données relationnelle.
- Aucun `AGENTS.md` n'est présent dans le dépôt. Les dossiers de référence AutoZen cités dans le brief ne sont pas présents dans ce workspace.
- Le planning gérant est implémenté dans `src/app/gestion/planning/page.tsx` et `src/features/planning/agenda/agenda-board.tsx`. Aucun de ces fichiers ni leurs composants de planning n'a été modifié.
- L'évaluation de départ en place comprend des questionnaires d'auto-évaluation, quatre modèles (B manuelle, B automatique, moto, poids lourd/remorque), une grille pratique de validation, un suivi des réponses et un PDF détaillé. Les évaluations locales font partie de l'état de démonstration sauvegardé par `src/lib/mock/persist.ts`.
- Les pièces sont déjà versionnées avec nom original, taille, date et auteur. Avant cette correction, les octets étaient rangés à plat dans `.data/pieces` par identifiant de version.

## Corrections réalisées

### Plannings personnels

- Ajout d'une vue jour/semaine/mois à `/moniteur/planning`, accessible depuis la navigation du compte moniteur.
- Ajout d'un calendrier personnel dans `/eleve/planning`. Les fonctions existantes de réservation, d'inscription au code et d'historique restent présentes.
- Ajout d'un accès « Planning » depuis la fiche élève vers une vue de lecture propre à cet élève. Elle rassemble ses leçons et ses inscriptions aux cours de code sans modifier le planning gérant.
- Les vues personnelles reprennent le design du planning gérant : grille horaire hebdomadaire, navigation par période, vues jour/mois, légende colorée et indicateurs personnels. Les cartes sont positionnées selon leur horaire et les chevauchements s'affichent côte à côte.
- Les données sont filtrées dans les API serveur à partir de la session : le moniteur reçoit ses rendez-vous affectés et ses indisponibilités ; l'élève reçoit ses rendez-vous et les cours de code auxquels il est inscrit.
- Le modèle transmis aux calendriers ne contient ni les données financières, ni les coordonnées privées, ni les notes internes du planning gérant.
- Les changements de période conservent les autres paramètres de la page élève, dont les filtres de réservation.
- Ajout de tests qui vérifient l'isolation des rendez-vous entre moniteurs et élèves, et l'exclusion des cours de code non inscrits.

### Stockage des nouveaux dépôts

- Les nouveaux fichiers de pièces et exemplaires de contrat sont rangés sous `école/année/mois/eleves/élève/catégorie/uuid`.
- Le nom d'origine, la date, l'auteur, la version et le rattachement au dossier restent dans les métadonnées existantes.
- La lecture vérifie d'abord le nouveau chemin puis l'ancien chemin `.data/pieces/<uuid>`. Aucun fichier historique n'est déplacé ni supprimé.
- Les dossiers sont créés avec le mode privé `0700` et les fichiers avec `0600`.
- Le modèle actuel n'a pas d'identifiant d'inscription distinct. Le chemin utilise donc l'identifiant stable de l'élève et la catégorie du document.
- Les liens de demande pointent vers l'espace connecté de l'élève ou du parent. Ils ne sont pas encore des liens de dépôt temporaires et révocables limités à une demande précise.

## Points d'évaluation relevés

- Les réponses complètes, le détail par dimension, les signatures, la validation et le suivi de transmission existent déjà dans le modèle local. Le PDF est généré depuis ces données et contient les réponses disponibles.
- La grille pratique enregistre maintenant la méthode (conduite en situation ou simulateur) et le support numérique (tablette ou ordinateur) dans deux champs distincts. Les brouillons historiques qui avaient « ordinateur » dans la méthode conservent l'information comme support ; la méthode reste à choisir.
- Le code contient quatre modèles de questionnaire, alors que le brief parle de deux modèles. La sélection actuelle s'appuie sur la boîte de vitesses ; les critères d'âge, de profil et d'expérience ainsi que les deux formulaires métier de référence ne sont pas fournis dans le dépôt.
- Aucun barème ni seuil d'âge ou de sélection n'a été changé ou ajouté. Les règles exactes de sélection restent à confirmer à partir des références client.
- L'état démonstration persiste localement sur disque, mais cela ne constitue pas une persistance de production en base de données.
- Le questionnaire en ligne de l'élève ne conserve pas encore son propre support matériel. Aucun appareil n'est déduit automatiquement.

## Vérifications

- `npm test` : 83 tests réussis, aucun échec.
- `npm run lint` : réussi, sans erreur ni avertissement. L'attribut `aria-invalid` non pris en charge par le radio a été retiré; le champ garde son message d'erreur associé au groupe.
- `NEXT_DIST_DIR=node_modules/.cache/next-validation npm run build` : réussi avec Next.js 16.5.2, vérification TypeScript et génération des 84 pages, sans avertissement de racine Turbopack. Le répertoire de build isolé laisse le cache du serveur de développement intact. Next.js a réécrit `tsconfig.json` pendant le build; ces changements automatiques ont été annulés.
- `npm audit` et `npm audit --omit=dev` : zéro vulnérabilité après mise à jour des dépendances transitives compatibles.
- `git diff --check` : réussi.
- Aucun envoi SMS ou e-mail réel n'a été effectué.
- Vérification navigateur et captures : non exécutées. Playwright/Puppeteer et un outil de navigateur ne sont pas disponibles dans cette session. La comparaison visuelle du planning gérant et des comptes personnels reste donc non vérifiée.

## Fichiers modifiés

- `src/app/eleve/planning/page.tsx`
- `src/app/gestion/eleves/[id]/page.tsx`
- `src/app/gestion/eleves/[id]/planning/page.tsx`
- `src/app/moniteur/planning/page.tsx`
- `src/components/moniteur/instructor-nav.tsx`
- `src/features/eleves/student-file-header.tsx`
- `src/features/evaluation/grid/school-grid-form.tsx`
- `src/features/evaluation/grid/school-grid-report.tsx`
- `src/features/planning/personal-calendar.tsx`
- `src/features/planning/personal-calendar-query.ts`
- `src/lib/api/eleve.ts`
- `src/lib/api/gestion.ts`
- `src/lib/api/moniteur.ts`
- `src/lib/mock/instructor-space.ts`
- `src/lib/mock/student-calendar.ts`
- `src/lib/mock/evaluation.ts`
- `src/lib/mock/student-files.ts`
- `src/lib/school-grid.ts`
- `src/lib/types.ts`
- `next.config.ts`
- `package.json`
- `package-lock.json`
- `src/features/reglages/regles-form.tsx`
- `tests/evaluation-grille.test.mts`
- `tests/planning-personnel.test.mts`

## À vérifier avant livraison complète

1. Fournir les deux modèles d'évaluation mentionnés par le client et leurs conditions exactes. Le dépôt ne contient pas ces références. Aucun seuil d'âge, barème ou règle d'éligibilité n'a été inventé; la sélection automatique actuelle n'a pas été remplacée sans règles métier.
2. Le questionnaire en ligne de l'élève ne sait pas identifier de façon fiable si l'appareil utilisé est une tablette ou un ordinateur. Le modèle d'évaluation pratique enregistre séparément la méthode et le support numérique.
3. Remplacer les liens de portail protégés par session par des liens temporaires et révocables limités aux justificatifs d'une demande. Cette fonction n'existe pas encore dans le modèle local.
4. Exécuter les parcours gérant, moniteur A/B et élève A/B dans un navigateur et enregistrer les captures de comparaison. Aucun outil navigateur n'est disponible dans cette session.
5. Le dépôt utilise un backend de démonstration sauvegardé dans un fichier local, sans schéma de base de données ni identifiant d'inscription séparé. Le stockage chronologique ajouté couvre les nouveaux dépôts locaux; le rattachement à une inscription et l'intégration de production nécessitent le backend réel.
