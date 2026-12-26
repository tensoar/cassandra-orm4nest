const noopDecorator = () => () => undefined;

class Logger {
  log() {}
  warn() {}
  error() {}
  debug() {}
  verbose() {}
}

module.exports = {
  Logger,
  Inject: noopDecorator,
  Injectable: noopDecorator,
  Module: noopDecorator,
  Global: noopDecorator,
};
