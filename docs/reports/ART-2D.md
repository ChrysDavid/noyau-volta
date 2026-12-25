# ART-2D : rendu Canvas 2D de secours

## État
Étape 1 livrée le 25/12 : version jouable complète dans l'arène de Vonkoro. Grand-Bassam et Ébrié affichent encore le décor de Vonkoro.

Vu tourner dans Chromium 161 avec `--disable-gpu --disable-software-rasterizer --disable-3d-apis` (contexte WebGL absent, vérifié dans la page), en 1280×720, avec le vrai jeu et le vrai moteur :
- match solo complet : 31 s, victoire 2 à 0, pause (chrono figé), progression enregistrée, défi suivant ; 57,7 images/s en moyenne ;
- duel complet au clavier : 27 s, 2 à 0, revanche immédiate ; 58,5 images/s en moyenne.
