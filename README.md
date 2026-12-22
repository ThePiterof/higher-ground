# Higher Ground

First-person rooftop parkour in the browser. Three.js, no build step; every texture and sound is made in code.

Play locally (modules need a web server):

    npm start        # then open http://localhost:8080

Check it:

    npm test                              # movement, route and rules, no browser needed
    node test/play.mjs                    # real browser, real key presses
    node test/shots.mjs out 2.5,17.2      # screenshots at those seconds of a test run
    node test/trace.mjs '{"all":true}'    # what the route follower does, move by move

Where to change things: how it feels, `TUNE` at the top of `js/player.js`; the route, `js/level.js`
(after moving anything, `npm test` says whether it can still be finished); light and haze, `js/sky.js`.
