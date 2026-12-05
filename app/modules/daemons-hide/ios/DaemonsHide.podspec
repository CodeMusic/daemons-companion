Pod::Spec.new do |s|
  s.name           = 'DaemonsHide'
  s.version        = '1.0.0'
  s.summary        = 'C-739: the app put away, as the home button puts it away -- the site pane\'s close'
  s.author         = 'CodeMusic'
  s.homepage       = 'https://github.com/CodeMusic/daemons-companion'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => 'https://github.com/CodeMusic/daemons-companion.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.swift'
end
