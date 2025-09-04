INFO HOW TO:

Środowiska:

Serwer JANUS:
**acc-janus.vm**

Uruchomienie usługi serwera:

cd /opt/janus/bin/
./janus -F /opt/janus/etc/janus

Serwer NPA
**dnb-test.vm2**

Poprawki dodane do istniejącego webphona.

Lokalizacja:
/usr2/www/tomcat/npa/webapps/axjACCnpa/acc/app/javascript/al_webaphone/al_webaphone_WebaphoneSip.js

Zmiany w pliku 'al_webaphone_WebaphoneSip.js'

```
function start(registrationsJson) {
    addScripts();
    buildPhoneUI(registrationsJson);
    changeState(namespace.Const.WEBAPHONE_STATE.REGISTERED);
}
```


```
function buildPhoneUI(reg) {
    console.log('@@@Budowanie UI');
    var json = JSON.parse(reg);
    var PhoneRegUser = json.registrations[0].user_uri;
    var PhoneRegServer = json.registrations[0].ws_server_uri;
    var PhoneRegUserPass = json.registrations[0].password;
    /** remove old phone menu */
    while (document.getElementsByClassName('phoneMenu')[0]) {
        document.getElementsByClassName('phoneMenu')[0].remove();
    }
    /** */
    /** remove spiner */
    while (document.getElementsByClassName('message fa fa-spinner fa-pulse')[0]) {
        document.getElementsByClassName('message fa fa-spinner fa-pulse')[0].remove();
    }
    /** */
    var target = getFreeTarget();
    infoDiv = document.createElement("div");
    target.appendChild(infoDiv);
    var remotePlayerHtml = "";
    remotePlayerHtml += '<iframe title="AltarWebPhone" src="https://acc-janus.vm/janustest/phone/?AltarUser=' + PhoneRegUser + '&AltarUserPass=' + PhoneRegUserPass + '" frameBorder="0" width="325" height="320" allow="camera; microphone"/>';
    this.infoDiv.innerHTML = remotePlayerHtml;
}
```


Serwer www aplikacji werbrtc-phone:
acc-janus.vm

Link:
https://acc-janus.vm/janustest/phone/?AltarUser=101&AltarUserPass=123456
https://acc-janus.vm/janustest/phone/?AltarUser=102&AltarUserPass=123456