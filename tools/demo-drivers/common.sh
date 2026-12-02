w(){ perl -e "select(undef,undef,undef,$1)"; }
d(){ herdr-app do "letta-memory.$1" >/dev/null 2>&1; }
reset_panel(){ d clear; d search-clear; d graph; herdr-app do layout.resize '{"id":"letta-memory-panel","px":1000}' >/dev/null; d "agent:Sage"; d fit; }
type_text(){ local s="" ch; for ((i=0;i<${#1};i++)); do s="$s${1:$i:1}"; d "search:$s"; w 0.11; done; }
