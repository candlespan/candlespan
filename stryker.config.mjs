/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.stryker.config.ts' },
  coverageAnalysis: 'perTest',
  // The first run without mutants takes longer than the usual 5 minutes if many files are measured at once.
  dryRunTimeoutMinutes: 20,
  // Without the files that only the tests in a browser reach, and without the views of the alerts, the compared symbols, the context menu,
  // the drawings, the events, the indicator sets, the layouts, the market info and the volume studies: tests without one
  // open some of them on their way, but only a browser checks what they show.
  mutate: [
    'src/**/*.ts',
    '!src/index.ts',
    '!src/controls/{button,choice,element,field,icons,legend-view,list,menu,menu-button,narrow,popup,price-field,spoken,state,surface,value-form}.ts',
    '!src/chart/{accessible-name,base-layer,chart-*,element,focus-ring,hold-guard,*-input,legend*,listen,pane-elements,surroundings,unavailable-chart}.ts',
    '!src/render/{css-color,overlay,theme,webgl-renderer}.ts',
    '!src/{chart-types,scales}/menu.ts',
    '!src/hit-list.ts',
    '!src/legend-rows/{line,row,view}.ts',
    '!src/indicators/{menu,settings-form,trader-controls}.ts',
    '!src/react/candlespan-chart.ts',
    '!src/svelte/chart-attachment.ts',
    '!src/controls/search/{field,match-list}.ts',
    '!src/alerts/{dialog,form-view,icons,layer,list-view,menu,paint}.ts',
    '!src/compare/{field,line,row-menu}.ts',
    '!src/context-menu/{menus,own-items,popup,triggers}.ts',
    '!src/drawings/{bar,controls,form,go-to,icons,list,panel,panels,tool-bar}.ts',
    '!src/market-info/{line,panel}.ts',
    '!src/events/{attach,detail-view,dialog,hover,kind-switches,layer,list-view,looks,mark,paint}.ts',
    '!src/indicators/sets/{dialog,pieces}.ts',
    '!src/indicators/volume-studies/handle.ts',
    '!src/layouts/menu.ts',
    // IndexedDB, which only a browser has.
    '!src/storage/table.ts',
    '!src/scripts/{browser-page,frame}.ts',
    // The sealing too: its tests bundle it, so no mutant would reach them. They break it by hand.
    '!src/run/{globals,seal}.ts',
    '!src/sandbox/{page,worker}.ts',
  ],
  // Leaves room for other work. More workers also make more mutants run into the time limit.
  concurrency: 3,
  // The names of hundreds of tests would hide the mutants that survived.
  clearTextReporter: { logTests: false, reportTests: false },
};
