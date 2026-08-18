import { httpRequest } from '../http-client.js'

/**
 * WhatsAppService basico - chama API HTTP de provedores de WhatsApp
 * (WPPConnect, Wuzapi, etc). url + api_key + session.
 *
 * Equivalente ao api/services/whatsapp/WhatsAppService.php.
 */

export class WhatsAppService {
  constructor(
    private readonly url: string,
    private readonly apiKey: string,
    private readonly session: string = 'default'
  ) {}

  private headers(): string[] {
    return [
      'Content-Type: application/json',
      'Accept: application/json',
      ...(this.apiKey ? ['Authorization: Bearer ' + this.apiKey] : []),
    ]
  }

  async sendText(numero: string, texto: string) {
    const url = this.url.replace(/\/$/, '') + `/api/${this.session}/send-message`
    return httpRequest('POST', url, { phone: numero, message: texto, isGroup: false }, this.headers(), 30, {})
  }

  async sendMedia(numero: string, base64: string, caption: string = '') {
    const url = this.url.replace(/\/$/, '') + `/api/${this.session}/send-image`
    return httpRequest('POST', url, { phone: numero, base64, caption, isGroup: false }, this.headers(), 60, {})
  }

  async getQrCode(session: string = this.session) {
    const url = this.url.replace(/\/$/, '') + `/api/${session}/start-session`
    return httpRequest('POST', url, {}, this.headers(), 15, {})
  }

  async status(session: string = this.session) {
    const url = this.url.replace(/\/$/, '') + `/api/${session}/check-connection-session`
    return httpRequest('GET', url, {}, this.headers(), 10, {})
  }
}
